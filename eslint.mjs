import js from '@eslint/js'
import tseslint from 'typescript-eslint'
import stylistic from '@stylistic/eslint-plugin'
import * as jsoncParser from 'jsonc-eslint-parser'
import prettierRecommended from 'eslint-plugin-prettier/recommended'

const codeFiles = ['**/*.{js,mjs,cjs,jsx,ts,mts,cts,tsx}']
const typedFiles = ['**/*.{ts,mts,cts,tsx}']
const dependencySections = new Set([
  'dependencies',
  'devDependencies',
  'peerDependencies',
  'optionalDependencies',
  'resolutions',
  'overrides',
])
const exactVersion =
  /^(?:workspace:)?\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/
const frameworkFilenames = new Set([
  'app',
  'layout',
  'page',
  'loading',
  'error',
  'global-error',
  'not-found',
  'template',
  'default',
  'route',
  'middleware',
  'instrumentation',
  'instrumentation-client',
  'head',
  'manifest',
  'robots',
  'sitemap',
  'icon',
  'apple-icon',
  'opengraph-image',
  'favicon',
  'index',
])

function propName(node) {
  return node.key.type === 'JSONLiteral' ? node.key.value : node.key.name
}

function memberName(node) {
  return node.computed ? node.property.value : node.property.name
}

function basenameOf(context) {
  const filename = context.physicalFilename
  if (!filename || filename === '<input>' || filename === '<text>') {
    return ''
  }
  return filename.split(/[\\/]/).pop() ?? ''
}

function zodMethodRule(methods, message) {
  return {
    meta: { type: 'problem', schema: [], messages: { forbidden: message } },
    create(context) {
      const services = context.sourceCode.parserServices
      const importsZod = context.sourceCode.ast.body.some(
        (node) =>
          node.type === 'ImportDeclaration' &&
          /^zod(?:\/|$)/.test(node.source.value) &&
          node.importKind !== 'type',
      )
      return {
        CallExpression(node) {
          if (
            node.callee.type !== 'MemberExpression' ||
            !methods.includes(memberName(node.callee))
          ) {
            return
          }
          if (services.program && services.esTreeNodeToTSNodeMap) {
            const tsNode = services.esTreeNodeToTSNodeMap.get(
              node.callee.property,
            )
            const symbol = services.program
              .getTypeChecker()
              .getSymbolAtLocation(tsNode)
            if (
              !symbol?.declarations?.some((declaration) =>
                /[/\\]zod[/\\]/.test(declaration.getSourceFile().fileName),
              )
            ) {
              return
            }
          } else if (!importsZod) {
            return
          }
          context.report({ node: node.callee, messageId: 'forbidden' })
        },
      }
    },
  }
}

function isDeclarativeFunction(node) {
  const parent = node.parent
  if (!parent) {
    return false
  }
  if (node.type === 'FunctionDeclaration') {
    return true
  }
  if (
    parent.type === 'MethodDefinition' ||
    parent.type === 'PropertyDefinition' ||
    parent.type === 'VariableDeclarator' ||
    parent.type === 'ExportDefaultDeclaration'
  ) {
    return true
  }
  return false
}

function isReactComponentFunction(node, filename) {
  if (!/\.tsx$/.test(filename)) {
    return false
  }
  if (
    node.type === 'FunctionDeclaration' &&
    /^[A-Z]/.test(node.id?.name ?? '')
  ) {
    return true
  }
  const parent = node.parent
  if (
    parent?.type === 'VariableDeclarator' &&
    parent.id.type === 'Identifier' &&
    /^[A-Z]/.test(parent.id.name)
  ) {
    return true
  }
  return false
}

function parameterIdentifier(parameter) {
  if (parameter.type === 'Identifier') {
    return parameter
  }
  if (
    parameter.type === 'AssignmentPattern' &&
    parameter.left.type === 'Identifier'
  ) {
    return parameter.left
  }
  return null
}

function expressParameterTypeName(annotation) {
  if (!annotation) {
    return null
  }
  if (annotation.type === 'TSUnknownKeyword') {
    return 'unknown'
  }
  if (annotation.type === 'TSAnyKeyword') {
    return 'any'
  }
  return typeReferenceName(annotation)
}

function isExpressHandler(parameters) {
  if (parameters.length < 3 || parameters.length > 4) {
    return false
  }
  const expressTypes = new Set(['Request', 'Response', 'NextFunction'])
  const typeNames = []
  for (const parameter of parameters) {
    const identifier = parameterIdentifier(parameter)
    if (!identifier) {
      return false
    }
    const annotation = identifier.typeAnnotation?.typeAnnotation
    const name = expressParameterTypeName(annotation)
    if (!name) {
      return false
    }
    typeNames.push(name)
  }
  if (parameters.length === 3) {
    return typeNames.every((name) => expressTypes.has(name))
  }
  const errorTypes = new Set(['Error', 'unknown', 'any', 'AppError'])
  return (
    errorTypes.has(typeNames[0]) &&
    typeNames.slice(1).every((name) => expressTypes.has(name))
  )
}

function typeLiteralPropertyCount(typeNode) {
  if (typeNode?.type !== 'TSTypeLiteral') {
    return null
  }
  let count = 0
  for (const member of typeNode.members) {
    if (
      member.type === 'TSPropertySignature' ||
      member.type === 'TSMethodSignature'
    ) {
      count += 1
    }
  }
  return count
}

function localTypeDeclaration(context, name) {
  for (const node of context.sourceCode.ast.body) {
    const candidate =
      node.type === 'ExportNamedDeclaration' ? node.declaration : node
    if (
      candidate?.type === 'TSTypeAliasDeclaration' &&
      candidate.id.name === name
    ) {
      return {
        node: candidate,
        exported: node.type === 'ExportNamedDeclaration',
        typeNode: candidate.typeAnnotation,
      }
    }
    if (
      candidate?.type === 'TSInterfaceDeclaration' &&
      candidate.id.name === name
    ) {
      return {
        node: candidate,
        exported: node.type === 'ExportNamedDeclaration',
        typeNode:
          candidate.extends.length === 0
            ? { type: 'TSTypeLiteral', members: candidate.body.body }
            : null,
      }
    }
  }
  return null
}

function typeReferenceName(typeNode) {
  if (typeNode?.type !== 'TSTypeReference') {
    return null
  }
  if (typeNode.typeName.type === 'Identifier') {
    return typeNode.typeName.name
  }
  return null
}

function countTypeNameReferences(context, name) {
  let count = 0
  const visited = new Set()
  const visit = (node) => {
    if (!node || typeof node !== 'object' || visited.has(node)) {
      return
    }
    visited.add(node)
    if (
      node.type === 'TSTypeReference' &&
      node.typeName?.type === 'Identifier' &&
      node.typeName.name === name
    ) {
      count += 1
    }
    for (const [key, value] of Object.entries(node)) {
      if (key === 'parent' || key === 'range' || key === 'loc') {
        continue
      }
      if (Array.isArray(value)) {
        for (const child of value) {
          visit(child)
        }
      } else if (value && typeof value === 'object' && value.type) {
        visit(value)
      }
    }
  }
  visit(context.sourceCode.ast)
  return count
}

export const sharedRules = {
  '@typescript-eslint/no-explicit-any': 'error',
}

export const companionPlugin = {
  rules: {
    'class-method-style': {
      meta: {
        type: 'suggestion',
        schema: [],
        messages: {
          methodDeclaration:
            'Use a class method declaration instead of a function-valued class field. Bind the method when passing it as a callback.',
          controllerMethod:
            'Controller methods must use async name(...): Promise<T> { ... }. Constructors are exempt.',
        },
      },
      create(context) {
        const isController = /Controller\.(?:[cm]?ts|tsx)$/.test(
          basenameOf(context),
        )
        const services = context.sourceCode.parserServices
        return {
          PropertyDefinition(node) {
            const value = node.value
            const isFunction =
              value?.type === 'ArrowFunctionExpression' ||
              value?.type === 'FunctionExpression'
            const typeNode =
              isController &&
              services.program &&
              services.esTreeNodeToTSNodeMap?.get(value ?? node)
            const callable =
              typeNode &&
              services.program
                .getTypeChecker()
                .getTypeAtLocation(typeNode)
                .getCallSignatures().length > 0
            if (isFunction || callable) {
              context.report({ node, messageId: 'methodDeclaration' })
            }
          },
          MethodDefinition(node) {
            if (!isController || node.kind === 'constructor') {
              return
            }
            const result = node.value.returnType?.typeAnnotation
            const isPromise =
              result?.type === 'TSTypeReference' &&
              result.typeName.type === 'Identifier' &&
              result.typeName.name === 'Promise' &&
              result.typeArguments?.params.length === 1
            if (
              node.kind !== 'method' ||
              node.static ||
              !node.value.async ||
              node.value.generator ||
              !isPromise
            ) {
              context.report({ node, messageId: 'controllerMethod' })
            }
          },
        }
      },
    },
    'no-default-switch': {
      meta: {
        type: 'problem',
        schema: [],
        messages: {
          defaultCase:
            'Default branches are not allowed in switches. Handle every option with an explicit case.',
        },
      },
      create(context) {
        return {
          SwitchCase(node) {
            if (node.test === null) {
              context.report({ node, messageId: 'defaultCase' })
            }
          },
        }
      },
    },
    'exact-dependency-versions': {
      meta: {
        type: 'problem',
        schema: [],
        messages: {
          notExact:
            'Dependency "{{name}}" uses "{{value}}". Pin an exact version, including workspace references.',
        },
      },
      create(context) {
        return {
          'JSONProperty:exit'(node) {
            let section = node.parent?.parent
            while (
              section?.type === 'JSONProperty' &&
              section.parent?.parent?.type === 'JSONProperty'
            ) {
              section = section.parent.parent
            }
            if (
              section?.type !== 'JSONProperty' ||
              !dependencySections.has(propName(section))
            ) {
              return
            }
            if (
              node.value.type !== 'JSONLiteral' ||
              typeof node.value.value !== 'string'
            ) {
              return
            }
            if (!exactVersion.test(node.value.value)) {
              context.report({
                node: node.value,
                messageId: 'notExact',
                data: { name: propName(node), value: node.value.value },
              })
            }
          },
        }
      },
    },
    'filename-pascal-case': {
      meta: {
        type: 'suggestion',
        schema: [],
        messages: {
          pascalCase:
            'File "{{filename}}" must use PascalCase (for example, UserRoutes.ts).',
        },
      },
      create(context) {
        return {
          Program(node) {
            const filename = basenameOf(context)
            if (
              !filename ||
              filename === 'eslint.mjs' ||
              filename.startsWith('.') ||
              /^[\w.-]+\.config\./.test(filename) ||
              /\.d\.[cm]?ts$/.test(filename)
            ) {
              return
            }
            const stem = filename.replace(/\.[^.]+$/, '')
            if (
              frameworkFilenames.has(stem) ||
              /^[A-Z][A-Za-z0-9]*$/.test(stem)
            ) {
              return
            }
            context.report({
              node,
              messageId: 'pascalCase',
              data: { filename },
            })
          },
        }
      },
    },
    'no-process-env': {
      meta: {
        type: 'problem',
        schema: [],
        messages: {
          noProcessEnv:
            'Read environment variables only in Env.ts and inject configuration elsewhere.',
        },
      },
      create(context) {
        if (basenameOf(context) === 'Env.ts') {
          return {}
        }
        const processNames = new Set(['process'])
        return {
          ImportDeclaration(node) {
            if (!['process', 'node:process'].includes(node.source.value)) {
              return
            }
            for (const specifier of node.specifiers) {
              if (
                specifier.type === 'ImportSpecifier' &&
                (specifier.imported.name ?? specifier.imported.value) === 'env'
              ) {
                context.report({ node: specifier, messageId: 'noProcessEnv' })
              }
              if (
                specifier.type === 'ImportDefaultSpecifier' ||
                specifier.type === 'ImportNamespaceSpecifier'
              ) {
                processNames.add(specifier.local.name)
              }
            }
          },
          MemberExpression(node) {
            if (
              memberName(node) === 'env' &&
              node.object.type === 'Identifier' &&
              processNames.has(node.object.name)
            ) {
              context.report({ node, messageId: 'noProcessEnv' })
            }
          },
          VariableDeclarator(node) {
            if (
              node.init?.type !== 'Identifier' ||
              !processNames.has(node.init.name) ||
              node.id.type !== 'ObjectPattern'
            ) {
              return
            }
            for (const property of node.id.properties) {
              if (
                property.type === 'Property' &&
                (property.key.name ?? property.key.value) === 'env'
              ) {
                context.report({ node: property, messageId: 'noProcessEnv' })
              }
            }
          },
        }
      },
    },
    'no-zod-default': zodMethodRule(
      ['default'],
      'Do not use Zod default(). Keep fields explicit and apply defaults where values are consumed.',
    ),
    'no-zod-optional': zodMethodRule(
      ['optional', 'nullable', 'partial', 'deepPartial'],
      'Use Zod nullish() for fields that accept null or undefined; required fields stay required.',
    ),
    'parameter-object-style': {
      meta: {
        type: 'suggestion',
        schema: [],
        messages: {
          tooManyPositional:
            'Use at most two positional parameters. For three or more values, take a single typed parameter object.',
          preferPositional:
            'Use positional parameters when a parameter object has only one or two fields.',
          useInlineType:
            'Parameter objects with three or four fields must use an inline type on the parameter.',
          useNamedType:
            'Parameter objects with five or more fields must use a separate named type.',
        },
      },
      create(context) {
        function checkFunction(node) {
          if (!isDeclarativeFunction(node)) {
            return
          }
          if (isReactComponentFunction(node, context.physicalFilename ?? '')) {
            return
          }

          const parameters = node.params.filter(
            (parameter) => parameter.type !== 'TSParameterProperty',
          )
          const positional = parameters.filter(
            (parameter) => parameter.type !== 'RestElement',
          )
          if (isExpressHandler(positional)) {
            return
          }
          const positionalCount = positional.length
          if (positionalCount > 2) {
            context.report({ node, messageId: 'tooManyPositional' })
            return
          }
          if (positionalCount !== 1) {
            return
          }

          const parameter = parameters[0]
          const typeAnnotation = parameter.typeAnnotation?.typeAnnotation
          if (!typeAnnotation) {
            return
          }

          const inlineCount = typeLiteralPropertyCount(typeAnnotation)
          if (inlineCount !== null) {
            if (inlineCount > 0 && inlineCount <= 2) {
              context.report({ node: parameter, messageId: 'preferPositional' })
            } else if (inlineCount >= 5) {
              context.report({ node: parameter, messageId: 'useNamedType' })
            }
            return
          }

          const typeName = typeReferenceName(typeAnnotation)
          if (
            !typeName ||
            typeName.endsWith('Props') ||
            !/(?:Params|Input|Options|Args|Request)$/.test(typeName)
          ) {
            return
          }

          const declaration = localTypeDeclaration(context, typeName)
          if (!declaration || declaration.exported) {
            return
          }

          const propertyCount = typeLiteralPropertyCount(declaration.typeNode)
          if (propertyCount === null || propertyCount < 1) {
            return
          }

          if (propertyCount <= 2) {
            context.report({ node: parameter, messageId: 'preferPositional' })
            return
          }

          const references = countTypeNameReferences(context, typeName)
          if (references !== 1) {
            return
          }
          if (propertyCount <= 4) {
            context.report({ node: parameter, messageId: 'useInlineType' })
          }
        }

        return {
          FunctionDeclaration: checkFunction,
          FunctionExpression: checkFunction,
          ArrowFunctionExpression: checkFunction,
        }
      },
    },
  },
}

export const sharedCodeConfig = {
  files: codeFiles,
  plugins: {
    companion: companionPlugin,
    '@typescript-eslint': tseslint.plugin,
    '@stylistic': stylistic,
  },
  rules: {
    ...sharedRules,
    'companion/no-process-env': 'error',
    'companion/class-method-style': 'error',
    'companion/parameter-object-style': 'error',
    'default-case': 'off',
    'companion/no-default-switch': 'error',
    '@stylistic/quotes': ['error', 'single', { avoidEscape: true }],
    '@stylistic/semi': ['error', 'never'],
  },
}

export const sharedPackageJsonConfig = {
  files: ['**/package.json'],
  languageOptions: {
    parser: jsoncParser,
    parserOptions: { jsonSyntax: 'JSON' },
  },
  plugins: { companion: companionPlugin },
  rules: { 'companion/exact-dependency-versions': 'error' },
}

export const sharedFilenameConfig = {
  files: codeFiles,
  plugins: { companion: companionPlugin },
  rules: { 'companion/filename-pascal-case': 'error' },
}

export const sharedZodConfig = {
  files: codeFiles,
  plugins: { companion: companionPlugin },
  rules: {
    'companion/no-zod-default': 'error',
    'companion/no-zod-optional': 'error',
  },
}

export default [
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/.next/**',
      '**/next-env.d.ts',
      '**/migrations/**',
    ],
  },
  { ...js.configs.recommended, files: codeFiles },
  ...tseslint.configs.recommendedTypeChecked.map((config) => ({
    ...config,
    files: typedFiles,
  })),
  sharedCodeConfig,
  sharedPackageJsonConfig,
  sharedFilenameConfig,
  sharedZodConfig,
  {
    files: typedFiles,
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@typescript-eslint/explicit-function-return-type': [
        'error',
        {
          allowExpressions: false,
          allowTypedFunctionExpressions: false,
          allowHigherOrderFunctions: false,
          allowDirectConstAssertionInArrowFunctions: false,
        },
      ],
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/switch-exhaustiveness-check': [
        'error',
        {
          allowDefaultCaseForExhaustiveSwitch: false,
          considerDefaultExhaustiveForUnions: false,
          requireDefaultForNonUnion: false,
        },
      ],
    },
  },
  {
    files: ['**/*.{js,mjs,cjs,jsx}'],
    languageOptions: { globals: { console: 'readonly' } },
  },
  {
    files: ['**/*Controller.{ts,mts,cts,tsx}'],
    rules: { '@typescript-eslint/require-await': 'off' },
  },
  prettierRecommended,
  {
    files: codeFiles,
    rules: { curly: ['error', 'all'] },
  },
]
