'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

function findTarget(x, y, group) {
  const element = document.elementFromPoint(x, y);
  const zone = element?.closest('[data-drawing-zone]');

  if (zone?.dataset.drawingZone !== group) {
    return null;
  }

  const index = element.closest('[data-part]')?.dataset.part;

  return { key: zone.dataset.target, index: index === undefined ? undefined : Number(index) };
}

export default function useDrawingDrag(group, onDrop) {
  const active = useRef(null);
  const [preview, setPreview] = useState(null);
  const suppressClick = useRef(false);

  function cancel() {
    active.current = null;
    setPreview(null);
  }

  useEffect(() => {
    function escape(event) {
      if (event.key === 'Escape') {
        cancel();
      }
    }

    window.addEventListener('keydown', escape);

    return () => window.removeEventListener('keydown', escape);
  }, []);

  const scrolling = preview?.scroll || 0;

  useEffect(() => {
    if (!scrolling) {
      return;
    }

    const timer = window.setInterval(() => {
      window.scrollBy({ top: scrolling, behavior: 'instant' });
    }, 20);

    return () => window.clearInterval(timer);
  }, [scrolling]);

  function grip(item, tap) {
    return {
      draggable: false,
      style: { touchAction: 'none', userSelect: 'none' },
      onPointerDown(event) {
        if (!event.isPrimary || event.button !== 0) {
          return;
        }

        suppressClick.current = false;
        active.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
        event.currentTarget.setPointerCapture(event.pointerId);
      },
      onPointerMove(event) {
        const start = active.current;

        if (start?.id !== event.pointerId) {
          return;
        }

        const { clientX: x, clientY: y } = event;

        if (!suppressClick.current && Math.hypot(x - start.x, y - start.y) < 6) {
          return;
        }

        suppressClick.current = true;
        const scroll = y < 95 ? -10 : y > window.innerHeight - 55 ? 10 : 0;
        setPreview({ x, y, scroll, label: item.label, target: findTarget(x, y, group) });
      },
      onPointerUp(event) {
        if (active.current?.id !== event.pointerId) {
          return;
        }

        const destination = findTarget(event.clientX, event.clientY, group);
        cancel();

        if (suppressClick.current) {
          if (destination) {
            onDrop(item, destination.key, destination.index);
          }
        } else if (event.pointerType === 'touch') {
          // A tap immediately after dragging may not produce a browser click.
          suppressClick.current = true;
          tap?.();
        }
      },
      onPointerCancel: cancel,
      onLostPointerCapture: cancel,
      onClick(event) {
        if (!suppressClick.current || event.detail === 0) {
          tap?.();
        }
      },
    };
  }

  function zone(key) {
    return {
      'data-drawing-zone': group,
      'data-target': key,
      'data-over': preview?.target?.key === key,
    };
  }

  const ghost = preview && createPortal(
    <span
      aria-hidden="true"
      className="pointer-events-none fixed z-[200] max-w-48 -translate-x-1/2 -translate-y-full truncate rounded bg-accent-cyan px-3 py-2 text-sm font-semibold text-slate-950 shadow-xl"
      style={{ top: preview.y - 12, left: preview.x }}
    >
      {preview.label}
    </span>,
    document.body,
  );

  return { grip, zone, ghost, over: preview?.target };
}
