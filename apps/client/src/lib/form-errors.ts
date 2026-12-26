import type { AnyFieldLikeMetaBase } from '@tanstack/react-form';
import { ClientResponseError } from 'pocketbase';

export function isBadRequest(error: unknown): boolean {
  return error instanceof ClientResponseError && error.status === 400;
}

export function fieldErrorCode(error: unknown, field: string): string | undefined {
  return error instanceof ClientResponseError ? error.response.data?.[field]?.code : undefined;
}

/** For `form.setFieldMeta`, when the server refuses a value: the form stays invalid until that value changes. */
export function refused(message: string) {
  // Under `onSubmit`, leaving the field would clear the error.
  return (meta: AnyFieldLikeMetaBase): AnyFieldLikeMetaBase => ({ ...meta, errorMap: { ...meta.errorMap, onChange: message }, errorSourceMap: { ...meta.errorSourceMap, onChange: 'field' } });
}
