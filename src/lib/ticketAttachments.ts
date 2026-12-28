import type { TicketAttachmentUpload } from './api';

export const TICKET_MAX_ATTACHMENTS = 6;
export const TICKET_MAX_IMAGE_BYTES = 900 * 1024; // 900 KiB
export const ALLOWED_IMAGE_MIME_TYPES = new Set<TicketAttachmentUpload['mimeType']>([
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/webp',
]);

const SAFE_DATA_IMAGE_REGEX = /^data:image\/(?:jpeg|png|gif|webp);base64,[A-Za-z0-9+/=]+$/;

export function isSafeTicketImageUrl(url: string): boolean {
  return SAFE_DATA_IMAGE_REGEX.test(url);
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  const kib = bytes / 1024;
  return `${kib < 10 ? kib.toFixed(1) : Math.round(kib)} KiB`;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read image file.'));
      }
    };
    reader.onerror = () => reject(new Error('Could not read image file.'));
    reader.readAsDataURL(file);
  });
}

export async function processTicketImageFiles(
  fileList: FileList | File[],
  existingCount: number
): Promise<{
  accepted: Array<TicketAttachmentUpload & { tempId: string }>;
  errors: string[];
}> {
  const files = Array.from(fileList);
  const errors: string[] = [];
  const accepted: Array<TicketAttachmentUpload & { tempId: string }> = [];

  const remainingSlots = Math.max(0, TICKET_MAX_ATTACHMENTS - existingCount);
  if (files.length > remainingSlots) {
    errors.push(`You can attach up to ${TICKET_MAX_ATTACHMENTS} images total.`);
  }

  for (const file of files.slice(0, remainingSlots)) {
    if (!ALLOWED_IMAGE_MIME_TYPES.has(file.type as TicketAttachmentUpload['mimeType'])) {
      errors.push(`"${file.name}" must be JPEG, PNG, GIF, or WebP.`);
      continue;
    }
    if (file.size === 0 || file.size > TICKET_MAX_IMAGE_BYTES) {
      errors.push(`"${file.name}" exceeds the 900 KiB limit.`);
      continue;
    }
    try {
      const dataUrl = await readFileAsDataUrl(file);
      if (!isSafeTicketImageUrl(dataUrl)) {
        errors.push(`"${file.name}" is not a valid image.`);
        continue;
      }
      accepted.push({
        tempId: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        name: file.name,
        mimeType: file.type as TicketAttachmentUpload['mimeType'],
        size: file.size,
        dataUrl,
      });
    } catch {
      errors.push(`Could not read "${file.name}".`);
    }
  }

  return { accepted, errors };
}
