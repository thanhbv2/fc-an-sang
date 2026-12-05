// Middleware toàn cục: xử lý lỗi tập trung cho mọi /functions/*
// Format lỗi thống nhất: { success:false, error, code }
export const onRequest = async (context: { request: Request; env: unknown; data: { current: unknown }; next: () => Promise<Response> }): Promise<Response> => {
  try {
    return await context.next();
  } catch (err) {
    const status = err instanceof Error && 'status' in err && typeof (err as { status: unknown }).status === 'number'
      ? (err as unknown as { status: number }).status
      : 500;
    const code = err instanceof Error && 'code' in err ? String((err as unknown as { code: unknown }).code) : 'INTERNAL';
    const message = err instanceof Error ? err.message : 'Lỗi không xác định';
    if (status >= 500) console.error('[api]', err); // logs vào wrangler tail
    return Response.json({ success: false, error: message, code }, { status });
  }
};
