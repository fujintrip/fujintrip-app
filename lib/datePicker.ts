// Open the browser's calendar when the traveller clicks or taps
// ANYWHERE in a date field, not only on the small calendar icon
// (owner request, Dec 25 2026). Chrome/Edge otherwise open it only
// from the icon; Safari/iOS already open it on tap.
//
// The calendar is the browser's own picker, drawn above the page by
// the browser, so no page container (hero, card, overflow:hidden,
// sticky header) can clip it, and the browser keeps it inside the
// viewport. Manual typing still works: digits are never intercepted.

// Keys that open the calendar from a focused field. Digits, Tab,
// Backspace and the other arrows keep their normal segment editing.
export const OPEN_PICKER_KEYS = ['Enter', ' ', 'ArrowDown'] as const;

type PickerInput = {
  type?: string;
  disabled?: boolean;
  readOnly?: boolean;
  showPicker?: () => void;
};

/** Ask the browser to show the calendar. Returns true when it was asked.
 *  showPicker throws when there is no user gesture, in a cross-origin
 *  frame, or on an old browser — then the field just keeps focus and
 *  typing still works. */
export function openDatePicker(el: PickerInput | null | undefined): boolean {
  if (!el || el.disabled || el.readOnly) return false;
  if (el.type !== 'date') return false;
  if (typeof el.showPicker !== 'function') return false;
  try {
    el.showPicker();
    return true;
  } catch {
    return false;
  }
}

/** Props to spread on any <input type="date">: click anywhere opens
 *  the calendar; Enter/Space/ArrowDown open it from the keyboard. */
export function datePickerProps() {
  return {
    onClick: (e: { currentTarget: PickerInput }) => {
      openDatePicker(e.currentTarget);
    },
    onKeyDown: (e: { key: string; currentTarget: PickerInput; preventDefault: () => void }) => {
      if ((OPEN_PICKER_KEYS as readonly string[]).includes(e.key) && openDatePicker(e.currentTarget)) {
        e.preventDefault();
      }
    },
    'aria-haspopup': 'dialog' as const,
    'data-date-picker': 'field',
  };
}
