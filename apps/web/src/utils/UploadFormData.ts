export type UploadProgress = {
  loaded: number
  total: number
  percent: number
}

type UploadFormDataParams = {
  url: string
  form: FormData
  onProgress: (progress: UploadProgress) => void
}

export function uploadFormData({
  url,
  form,
  onProgress,
}: UploadFormDataParams): Promise<Response> {
  return new Promise((resolve, reject): void => {
    const xhr = new XMLHttpRequest()
    xhr.open('POST', url)
    xhr.responseType = 'text'

    xhr.upload.onprogress = (event): void => {
      if (!event.lengthComputable || event.total <= 0) {
        return
      }
      const percent = Math.min(
        100,
        Math.round((event.loaded / event.total) * 100),
      )
      onProgress({
        loaded: event.loaded,
        total: event.total,
        percent,
      })
    }

    xhr.onload = (): void => {
      const contentType =
        xhr.getResponseHeader('Content-Type') ?? 'application/json'
      resolve(
        new Response(xhr.responseText, {
          status: xhr.status,
          statusText: xhr.statusText,
          headers: { 'Content-Type': contentType },
        }),
      )
    }

    xhr.onerror = (): void => {
      reject(new Error('Upload network error'))
    }

    xhr.onabort = (): void => {
      reject(new Error('Upload cancelled'))
    }

    xhr.send(form)
  })
}
