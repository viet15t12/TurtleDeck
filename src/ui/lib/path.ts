export function samePath(a?: string | null, b?: string | null): boolean {
  return Boolean(a && b && a === b);
}

export function fileName(filePath?: string | null): string {
  if (!filePath) return 'Không tên';
  const normalized = filePath.replace(/\\/g, '/');
  const parts = normalized.split('/');
  return parts[parts.length - 1] || filePath;
}

