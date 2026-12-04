import { vi } from 'vitest';

export interface FakeUploadResponse {
  status: number;
  body: unknown;
}

export interface SentUpload {
  method: string;
  url: string;
  file: File;
}

/** Thay `XMLHttpRequest` bằng bản trả lời tự động (không tiến trình) cho các test tải tệp lên (`uploadWithProgress`). */
export function stubUpload(respond: (file: File, url: string) => FakeUploadResponse): SentUpload[] {
  const sent: SentUpload[] = [];
  class AutoXhr {
    upload = { onprogress: null as unknown };
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    status = 0;
    responseText = '';
    private method = '';
    private url = '';
    open = (method: string, url: string) => {
      this.method = method;
      this.url = url;
    };
    setRequestHeader = () => undefined;
    getResponseHeader = () => null;
    send = (body: FormData) => {
      const file = body.get('file') as File;
      sent.push({ method: this.method, url: this.url, file });
      const reply = respond(file, this.url);
      this.status = reply.status;
      this.responseText = JSON.stringify(reply.body);
      setTimeout(() => this.onload?.(), 0);
    };
  }
  vi.stubGlobal('XMLHttpRequest', AutoXhr);
  return sent;
}
