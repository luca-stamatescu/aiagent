import { useToast } from "@/hooks/use-toast"

interface ApiWrapperOptions<TData, TError = any> {
  successMessage?: string
  errorMessage?: string | ((error: TError) => string)
  loadingState?: [boolean, React.Dispatch<React.SetStateAction<boolean>>]
  onError?: (error: TError) => void
  onSuccess?: (data: TData) => void
  onFinally?: () => void
  toastDuration?: number
}

const DEFAULT_TOAST_DURATION = 3000

export const createApiWrapper = (toast: ReturnType<typeof useToast>["toast"]) => {
  return async function apiWrapper<TData, TError = any>(
    operation: () => Promise<TData>,
    options: ApiWrapperOptions<TData, TError> = {}
  ): Promise<TData | null> {
    const {
      successMessage = "Operation completed successfully.",
      errorMessage = "Operation failed. Please try again.",
      loadingState,
      onError,
      onSuccess,
      onFinally,
      toastDuration = DEFAULT_TOAST_DURATION
    } = options

    const [, setIsLoading] = loadingState || [null, () => {}]

    try {
      setIsLoading(true)
      const result = await operation()
      
      toast({
        title: "Success",
        description: typeof successMessage === 'function' ? successMessage(result) : successMessage,
        duration: toastDuration,
        variant: "success"
      })
      
      if (onSuccess) {
        onSuccess(result)
      }
      
      return result
    } catch (error) {
      console.error('Operation Error:', error)
      toast({
        title: "Error",
        description: typeof errorMessage === 'function' ? errorMessage(error as TError) : errorMessage,
        variant: "destructive",
        duration: toastDuration,
      })
      
      if (onError) {
        onError(error as TError)
      }
      
      return null
    } finally {
      setIsLoading(false)
      if (onFinally) {
        onFinally()
      }
    }
  }
}