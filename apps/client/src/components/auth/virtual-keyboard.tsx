import { ArrowBigUp, CornerDownLeft, Delete, Space, X } from 'lucide-react';
import { type KeyboardEvent as ReactKeyboardEvent, type ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

type KeyKind = 'char' | 'shift' | 'space' | 'backspace' | 'submit' | 'cancel';

interface KeyDef {
  kind: KeyKind;
  char?: string;
  label: ReactNode;
  ariaLabel: string;
  span?: number;
}

interface Props {
  onChar: (c: string) => void;
  onBackspace: () => void;
  onSubmit: () => void;
  onCancel: () => void;
  submitDisabled?: boolean;
  submitLabel: string;
  cancelLabel: string;
  shiftLabel: string;
  spaceLabel: string;
  backspaceLabel: string;
}

const SHIFTED_DIGITS: Record<string, string> = {
  '1': '!',
  '2': '@',
  '3': '#',
  '4': '$',
  '5': '%',
  '6': '^',
  '7': '&',
  '8': '*',
  '9': '(',
  '0': ')',
};

const DIGITS = '1234567890'.split('');
const ROW_1 = 'qwertyuiop'.split('');
const ROW_2 = 'asdfghjkl'.split('');
const ROW_3 = 'zxcvbnm'.split('');

function charKey(c: string, shift: boolean): KeyDef {
  const out = shift ? (SHIFTED_DIGITS[c] ?? c.toUpperCase()) : c;
  return { kind: 'char', char: out, label: out, ariaLabel: out };
}

export function VirtualKeyboard({ onChar, onBackspace, onSubmit, onCancel, submitDisabled = false, submitLabel, cancelLabel, shiftLabel, spaceLabel, backspaceLabel }: Props) {
  const [shift, setShift] = useState(false);
  const [row, setRow] = useState(1);
  const [col, setCol] = useState(0);
  const buttonRefs = useRef<Array<Array<HTMLButtonElement | null>>>([]);

  const rows = useMemo<KeyDef[][]>(() => {
    return [
      DIGITS.map((c) => charKey(c, shift)),
      ROW_1.map((c) => charKey(c, shift)),
      ROW_2.map((c) => charKey(c, shift)),
      ROW_3.map((c) => charKey(c, shift)),
      [
        { kind: 'shift', label: <ArrowBigUp className={cn('h-4 w-4', shift && 'fill-current')} />, ariaLabel: shiftLabel, span: 2 },
        { kind: 'space', label: <Space className="h-4 w-4" />, ariaLabel: spaceLabel, span: 6 },
        { kind: 'backspace', label: <Delete className="h-4 w-4" />, ariaLabel: backspaceLabel, span: 2 },
      ],
      [
        {
          kind: 'cancel',
          label: (
            <span className="inline-flex items-center gap-1.5">
              <X className="h-4 w-4" />
              {cancelLabel}
            </span>
          ),
          ariaLabel: cancelLabel,
          span: 5,
        },
        {
          kind: 'submit',
          label: (
            <span className="inline-flex items-center gap-1.5">
              <CornerDownLeft className="h-4 w-4" />
              {submitLabel}
            </span>
          ),
          ariaLabel: submitLabel,
          span: 5,
        },
      ],
    ];
  }, [shift, shiftLabel, spaceLabel, backspaceLabel, cancelLabel, submitLabel]);

  // Keep cursor inside bounds when the rows array changes shape.
  useEffect(() => {
    if (row >= rows.length) {
      setRow(rows.length - 1);
      setCol(0);
      return;
    }

    if (col >= rows[row].length) {
      setCol(rows[row].length - 1);
    }
  }, [rows, row, col]);

  useLayoutEffect(() => {
    const btn = buttonRefs.current[row]?.[col];
    btn?.focus();
  }, [row, col]);

  const activate = useCallback(
    (key: KeyDef) => {
      switch (key.kind) {
        case 'char':
          if (key.char) {
            onChar(key.char);
          }

          break;
        case 'shift':
          setShift((s) => !s);
          break;
        case 'space':
          onChar(' ');
          break;
        case 'backspace':
          onBackspace();
          break;
        case 'submit':
          if (!submitDisabled) {
            onSubmit();
          }

          break;
        case 'cancel':
          onCancel();
          break;
      }
    },
    [onChar, onBackspace, onSubmit, onCancel, submitDisabled],
  );

  const move = useCallback(
    (dRow: number, dCol: number) => {
      const targetRow = Math.max(0, Math.min(rows.length - 1, row + dRow));
      const targetRowLen = rows[targetRow].length;
      const targetCol = dRow !== 0 ? Math.min(col, targetRowLen - 1) : Math.max(0, Math.min(targetRowLen - 1, col + dCol));
      setRow(targetRow);
      setCol(submitDisabled && rows[targetRow][targetCol].kind === 'submit' ? 0 : targetCol);
    },
    [rows, row, col, submitDisabled],
  );

  const handleKeyDown = useCallback(
    (e: ReactKeyboardEvent<HTMLButtonElement>) => {
      switch (e.key) {
        case 'ArrowUp':
          e.preventDefault();
          move(-1, 0);
          break;
        case 'ArrowDown':
          if (row < rows.length - 1) {
            e.preventDefault();
            move(1, 0);
          }
          break;
        case 'ArrowLeft':
          e.preventDefault();
          move(0, -1);
          break;
        case 'ArrowRight':
          e.preventDefault();
          move(0, 1);
          break;
      }
    },
    [move, row, rows.length],
  );

  return (
    <div className="group/keyboard flex flex-col gap-1.5 rounded-md border border-border/60 bg-muted/30 p-2">
      {rows.map((rowDefs, rIdx) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: rows are positional and stable across renders
        <div key={rIdx} className="grid grid-cols-10 gap-1">
          {rowDefs.map((key, cIdx) => {
            const isActive = rIdx === row && cIdx === col;
            const isSubmit = key.kind === 'submit';
            const variant = isSubmit ? 'default' : key.kind === 'cancel' ? 'ghost' : 'secondary';
            return (
              <Button
                // biome-ignore lint/suspicious/noArrayIndexKey: cells are positional within a row
                key={cIdx}
                ref={(el) => {
                  if (!buttonRefs.current[rIdx]) {
                    buttonRefs.current[rIdx] = [];
                  }

                  buttonRefs.current[rIdx][cIdx] = el;
                }}
                type="button"
                variant={variant}
                disabled={key.kind === 'submit' && submitDisabled}
                aria-label={key.ariaLabel}
                tabIndex={isActive ? 0 : -1}
                onClick={() => activate(key)}
                onKeyDown={handleKeyDown}
                onFocus={() => {
                  setRow(rIdx);
                  setCol(cIdx);
                }}
                className={cn('h-10 min-w-0 border-2 border-solid border-transparent px-0 text-sm font-medium', isActive && 'group-focus-within/keyboard:border-sky-400')}
                style={{ gridColumn: `span ${key.span ?? 1} / span ${key.span ?? 1}` }}
              >
                {key.label}
              </Button>
            );
          })}
        </div>
      ))}
    </div>
  );
}
