export interface CloudinaryUploadResult {
  secureUrl: string;
  publicId: string;
  bytes: number;
  format: string;
}

const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
const ALLOWED_MIME_TYPES = [
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
];

export function getCloudinaryConfig() {
  const cloudName = (import.meta.env.VITE_CLOUDINARY_CLOUD_NAME || '').trim();
  const uploadPreset = (import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET || '').trim();
  const folder = (import.meta.env.VITE_CLOUDINARY_FOLDER || 'vms/vehicles').trim();
  return { cloudName, uploadPreset, folder };
}

export function isCloudinaryConfigured(): boolean {
  const { cloudName, uploadPreset } = getCloudinaryConfig();
  return Boolean(cloudName && uploadPreset);
}

export function validateVehicleImageFile(file: File): string | null {
  if (!file) {
    return 'Không tìm thấy tệp ảnh được chọn.';
  }
  if (!ALLOWED_MIME_TYPES.includes(file.type.toLowerCase()) && !file.type.startsWith('image/')) {
    return 'Định dạng tệp không hợp lệ. Vui lòng chỉ chọn ảnh (JPG, PNG, WEBP, GIF).';
  }
  if (file.size > MAX_IMAGE_SIZE_BYTES) {
    const sizeMb = (file.size / (1024 * 1024)).toFixed(1);
    return `Dung lượng ảnh (${sizeMb} MB) vượt quá giới hạn cho phép 5 MB. Vui lòng chọn ảnh nhỏ hơn.`;
  }
  return null;
}

export function uploadImageToCloudinary(
  file: File,
  onProgress?: (percent: number) => void
): Promise<CloudinaryUploadResult> {
  const validationError = validateVehicleImageFile(file);
  if (validationError) {
    return Promise.reject(new Error(validationError));
  }

  const { cloudName, uploadPreset, folder } = getCloudinaryConfig();
  if (!cloudName || !uploadPreset) {
    return Promise.reject(
      new Error(
        'Chưa cấu hình Cloudinary (VITE_CLOUDINARY_CLOUD_NAME và VITE_CLOUDINARY_UPLOAD_PRESET trong frontend/.env).'
      )
    );
  }

  const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/upload`;
  const formData = new FormData();
  formData.append('file', file);
  formData.append('upload_preset', uploadPreset);
  if (folder) {
    formData.append('folder', folder);
  }

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', endpoint, true);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) {
        const percent = Math.min(99, Math.round((event.loaded / event.total) * 100));
        onProgress(percent);
      }
    };

    xhr.onload = () => {
      try {
        const response = JSON.parse(xhr.responseText || '{}');
        if (xhr.status >= 200 && xhr.status < 300 && response.secure_url) {
          onProgress?.(100);
          resolve({
            secureUrl: response.secure_url,
            publicId: response.public_id || '',
            bytes: response.bytes || file.size,
            format: response.format || '',
          });
        } else {
          const detail = response?.error?.message || `HTTP ${xhr.status}`;
          reject(new Error(`Tải ảnh lên Cloudinary thất bại: ${detail}`));
        }
      } catch {
        reject(new Error(`Phản hồi không hợp lệ từ Cloudinary (HTTP ${xhr.status}).`));
      }
    };

    xhr.onerror = () => {
      reject(new Error('Không thể kết nối tới Cloudinary. Vui lòng kiểm tra kết nối mạng và thử lại.'));
    };

    xhr.ontimeout = () => {
      reject(new Error('Quá thời gian tải ảnh lên Cloudinary. Vui lòng thử lại.'));
    };

    xhr.timeout = 45000;
    xhr.send(formData);
  });
}
