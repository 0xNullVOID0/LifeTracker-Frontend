// Page level error notice, shares the .warning card styling
export function ErrorNote({ message }: { message: string | null }) {
  if (!message) return null
  return (
    <p className="warning warning-strong" role="alert">
      {message}
    </p>
  )
}
