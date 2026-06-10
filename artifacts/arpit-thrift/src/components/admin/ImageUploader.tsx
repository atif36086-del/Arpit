import { useRef, useState, useCallback } from "react";
import { Upload, X, ImageIcon, Loader2 } from "lucide-react";

interface UploadingFile {
  id: string;
  name: string;
  preview: string;
  progress: number;
  error?: string;
  done: boolean;
}

interface ImageUploaderProps {
  images: string[];
  onChange: (images: string[]) => void;
  maxImages?: number;
}

const API_BASE = (import.meta.env.VITE_API_URL as string | undefined) ?? "/api";

async function requestPresignedUrl(file: File): Promise<{ uploadURL: string; objectPath: string }> {
  const token = localStorage.getItem("arpit_admin_token");
  const resp = await fetch(`${API_BASE}/storage/uploads/request-url`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ name: file.name, size: file.size, contentType: file.type }),
  });
  if (!resp.ok) {
    const err = await resp.json().catch(() => ({})) as { error?: string };
    throw new Error(err.error ?? "Failed to get upload URL");
  }
  return resp.json();
}

async function uploadToGCS(uploadURL: string, file: File, onProgress: (p: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.upload.addEventListener("progress", (e) => {
      if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100));
    });
    xhr.addEventListener("load", () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve();
      else reject(new Error(`Upload failed: ${xhr.status}`));
    });
    xhr.addEventListener("error", () => reject(new Error("Network error during upload")));
    xhr.open("PUT", uploadURL);
    xhr.setRequestHeader("Content-Type", file.type);
    xhr.send(file);
  });
}

export function ImageUploader({ images, onChange, maxImages = 6 }: ImageUploaderProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState<UploadingFile[]>([]);
  const [isDragging, setIsDragging] = useState(false);

  const handleFiles = useCallback(
    async (files: FileList | File[]) => {
      const fileArr = Array.from(files).filter((f) => f.type.startsWith("image/"));
      const remaining = maxImages - images.length;
      const toUpload = fileArr.slice(0, remaining);
      if (!toUpload.length) return;

      const newUploads: UploadingFile[] = toUpload.map((f) => ({
        id: Math.random().toString(36).slice(2),
        name: f.name,
        preview: URL.createObjectURL(f),
        progress: 0,
        done: false,
      }));

      setUploading((prev) => [...prev, ...newUploads]);

      for (let i = 0; i < toUpload.length; i++) {
        const file = toUpload[i];
        const upload = newUploads[i];

        try {
          const { uploadURL, objectPath } = await requestPresignedUrl(file);

          await uploadToGCS(uploadURL, file, (progress) => {
            setUploading((prev) =>
              prev.map((u) => (u.id === upload.id ? { ...u, progress } : u))
            );
          });

          const serveUrl = `${API_BASE}/storage${objectPath}`;
          onChange([...images, serveUrl]);

          setUploading((prev) =>
            prev.map((u) => (u.id === upload.id ? { ...u, progress: 100, done: true } : u))
          );

          setTimeout(() => {
            setUploading((prev) => prev.filter((u) => u.id !== upload.id));
            URL.revokeObjectURL(upload.preview);
          }, 1200);
        } catch (err) {
          const message = err instanceof Error ? err.message : "Upload failed";
          setUploading((prev) =>
            prev.map((u) => (u.id === upload.id ? { ...u, error: message } : u))
          );
        }
      }
    },
    [images, onChange, maxImages]
  );

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setIsDragging(false);
      handleFiles(e.dataTransfer.files);
    },
    [handleFiles]
  );

  const removeImage = (url: string) => {
    onChange(images.filter((img) => img !== url));
  };

  const removeUploading = (id: string) => {
    setUploading((prev) => {
      const u = prev.find((x) => x.id === id);
      if (u) URL.revokeObjectURL(u.preview);
      return prev.filter((x) => x.id !== id);
    });
  };

  const canUploadMore = images.length + uploading.filter((u) => !u.error).length < maxImages;

  return (
    <div className="space-y-3">
      {/* Upload zone */}
      {canUploadMore && (
        <div
          className={`border-2 border-dashed rounded-none transition-colors cursor-pointer ${
            isDragging ? "border-black bg-black/5" : "border-black/20 hover:border-black/50"
          }`}
          onClick={() => inputRef.current?.click()}
          onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
        >
          <div className="flex flex-col items-center justify-center py-8 gap-2 text-center px-4">
            <div className="w-10 h-10 rounded-full bg-black/5 flex items-center justify-center">
              <Upload className="w-5 h-5 text-black/40" />
            </div>
            <div>
              <p className="text-sm font-bold text-black/60">
                Click to upload or drag &amp; drop
              </p>
              <p className="text-xs text-black/30 mt-0.5">
                JPEG, PNG, WebP — up to 10MB each · {images.length}/{maxImages} uploaded
              </p>
            </div>
          </div>
          <input
            ref={inputRef}
            type="file"
            accept="image/jpeg,image/jpg,image/png,image/webp"
            multiple
            className="hidden"
            onChange={(e) => e.target.files && handleFiles(e.target.files)}
          />
        </div>
      )}

      {/* Image previews — uploaded + uploading */}
      {(images.length > 0 || uploading.length > 0) && (
        <div className="grid grid-cols-3 gap-2">
          {/* Completed images */}
          {images.map((url, i) => (
            <div key={url} className="relative group aspect-square border border-black/10">
              <img
                src={url}
                alt={`Product image ${i + 1}`}
                className="w-full h-full object-cover"
              />
              {i === 0 && (
                <span className="absolute bottom-0 left-0 right-0 bg-black text-white text-[9px] font-bold uppercase tracking-wider text-center py-0.5">
                  Main
                </span>
              )}
              <button
                type="button"
                onClick={() => removeImage(url)}
                className="absolute top-1 right-1 w-5 h-5 bg-red-500 text-white rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          ))}

          {/* In-progress uploads */}
          {uploading.map((u) => (
            <div key={u.id} className="relative aspect-square border border-black/10 bg-gray-50 overflow-hidden">
              <img src={u.preview} alt={u.name} className="w-full h-full object-cover opacity-50" />
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-1">
                {u.error ? (
                  <>
                    <span className="text-red-500 text-xs font-bold text-center px-1">
                      {u.error}
                    </span>
                    <button
                      type="button"
                      onClick={() => removeUploading(u.id)}
                      className="text-xs text-black/50 underline"
                    >
                      Remove
                    </button>
                  </>
                ) : u.done ? (
                  <div className="w-6 h-6 bg-green-500 rounded-full flex items-center justify-center">
                    <svg className="w-3 h-3 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                    </svg>
                  </div>
                ) : (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin text-black/60" />
                    <div className="w-16 h-1 bg-black/10 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-black transition-all duration-200"
                        style={{ width: `${u.progress}%` }}
                      />
                    </div>
                    <span className="text-xs text-black/40">{u.progress}%</span>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Empty state hint */}
      {images.length === 0 && uploading.length === 0 && (
        <div className="flex items-center gap-2 text-xs text-black/30">
          <ImageIcon className="w-3.5 h-3.5" />
          <span>No images added yet. Upload at least one product photo.</span>
        </div>
      )}
    </div>
  );
}
