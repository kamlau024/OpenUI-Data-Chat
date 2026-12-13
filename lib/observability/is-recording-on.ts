/** Recording is optional: without all three variables nothing is sent anywhere. */
export function isRecordingOn(): boolean {
  return Boolean(process.env.LANGFUSE_PUBLIC_KEY && process.env.LANGFUSE_SECRET_KEY && process.env.LANGFUSE_BASE_URL);
}
