import { useEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import './Modal.css';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  label: string;
  children: ReactNode;
}

export default function Modal({ open, onClose, label, children }: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className="modal"
      aria-label={label}
      onClose={onClose}
      onClick={(e) => { if (e.target === ref.current) onClose(); }}
    >
      {/* Children stay mounted while closing so focus is still inside the dialog and the browser
          returns it to the opener; Site remounts the form per open via its `key`. */}
      <div className="modal-body">{children}</div>
      <button type="button" className="modal-close" aria-label="Close dialog" onClick={onClose}>
        <X size={22} aria-hidden="true" />
      </button>
    </dialog>
  );
}
