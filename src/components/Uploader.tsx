import { useRef } from "react";

interface Props {
  onSelect: (file: File) => void;
  disabled: boolean;
}

/**
 * Two entry points to the same handler: a plain file picker (upload) and a
 * camera-capture input. On mobile, `capture="environment"` opens the rear
 * camera directly; on desktop it falls back to a file dialog.
 */
export default function Uploader({ onSelect, disabled }: Props) {
  const uploadRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);

  const handle = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) onSelect(file);
    e.target.value = ""; // allow re-selecting the same file
  };

  return (
    <div className="uploader">
      <input
        ref={uploadRef}
        type="file"
        accept="image/*"
        hidden
        onChange={handle}
      />
      <input
        ref={cameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={handle}
      />
      <button disabled={disabled} onClick={() => uploadRef.current?.click()}>
        Upload image
      </button>
      <button disabled={disabled} onClick={() => cameraRef.current?.click()}>
        Take photo
      </button>
    </div>
  );
}
