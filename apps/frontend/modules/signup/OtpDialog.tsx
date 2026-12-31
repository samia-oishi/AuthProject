'use client';

import { useMutation } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { ERROR_CODES } from '@repo/contracts/constants/error-codes';
import { isApiError } from '@/shared/api-error';
import { Alert } from '@/shared/components/Alert';
import { Button } from '@/shared/components/Button';
import { Dialog } from '@/shared/components/Dialog';
import { Form } from '@/shared/components/Form';
import { SubmitButton } from '@/shared/components/SubmitButton';
import { errorMessage } from '@/shared/form-errors';
import { verifyEmail } from './signup.api';
import { OTP_IDS } from './testids';

type OtpDialogProps = {
  email: string;
  onVerified: () => void;
  /** The sign-up is gone (expired, too many wrong codes, or the username was taken). `message` says which. */
  onRestart: (message: string) => void;
  /** Someone verified this email first, in another browser. */
  onAccountExists: () => void;
  /** "Wrong email? Go back": close and fix the email. */
  onWrongEmail: () => void;
  /** Esc, then "Leave": close, but keep the sign-up so it can be continued. */
  onLeave: () => void;
};

/** The "enter your 6-digit code" window. It is only rendered while it is open. */
export function OtpDialog({ email, onVerified, onRestart, onAccountExists, onWrongEmail, onLeave }: OtpDialogProps) {
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const verify = useMutation({
    mutationFn: verifyEmail,
    onSuccess: onVerified,
    onError: (err) => {
      if (isApiError(err, ERROR_CODES.WRONG_CODE)) {
        const left = err.attemptsLeft ?? 0;
        setError(`Wrong code. ${left} ${left === 1 ? 'attempt' : 'attempts'} left.`);
        setCode('');
        inputRef.current?.focus();
      } else if (isApiError(err, ERROR_CODES.INVALID_OR_EXPIRED_CODE) || isApiError(err, ERROR_CODES.USERNAME_TAKEN)) {
        // The sign-up was deleted. To try again (and get a new code), the visitor signs up again.
        onRestart(err.message);
      } else if (isApiError(err, ERROR_CODES.ACCOUNT_EXISTS)) {
        onAccountExists();
      } else if (isApiError(err) && err.fields.code) {
        setError(err.fields.code);
      } else {
        setError(errorMessage(err));
      }
    },
  });

  function handleChange(value: string) {
    const digits = value.replace(/\D/g, '').slice(0, 6); // keep digits only, at most 6
    setCode(digits);
    setError(null);
    if (digits.length === 6 && !verify.isPending) verify.mutate({ code: digits }); // submit by itself
  }

  return (
    <Dialog open title="Check your email" onEscape={() => setConfirmLeave(true)} testId={OTP_IDS.DIALOG}>
      {confirmLeave ? (
        <div data-testid={OTP_IDS.LEAVE_CONFIRM} className="flex flex-col gap-4">
          <p>Leave verification? You can come back to it from the sign-up page.</p>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setConfirmLeave(false)} data-testid={OTP_IDS.LEAVE_NO} autoFocus>
              Keep verifying
            </Button>
            <Button onClick={onLeave} data-testid={OTP_IDS.LEAVE_YES}>
              Leave
            </Button>
          </div>
        </div>
      ) : (
        <Form
          onSubmit={(event) => {
            event.preventDefault();
            if (code.length === 6) verify.mutate({ code });
          }}
        >
          <p data-testid={OTP_IDS.SENT_TO} className="text-sm text-muted">
            We sent a 6-digit code to <strong className="text-ink">{email}</strong>. It works for 10 minutes.
          </p>

          <label htmlFor="otp-code" className="text-sm font-medium">
            6-digit code
          </label>
          <input
            id="otp-code"
            ref={inputRef}
            data-testid={OTP_IDS.CODE}
            value={code}
            onChange={(event) => handleChange(event.target.value)}
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            readOnly={verify.isPending}
            autoFocus
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? 'otp-error' : undefined}
            className="rounded-lg border border-line px-3 py-2 text-center font-mono text-2xl tracking-[0.5em] outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
          />
          {error && (
            <div id="otp-error">
              <Alert tone="danger" testId={OTP_IDS.ERROR}>
                {error}
              </Alert>
            </div>
          )}

          <p className="text-sm text-muted">No code? Go back and sign up again: a new code is sent.</p>
          <div>
            <Button variant="ghost" onClick={onWrongEmail} data-testid={OTP_IDS.WRONG_EMAIL}>
              Wrong email? Go back
            </Button>
          </div>
          <SubmitButton pending={verify.isPending} pendingText="Checking…" disabled={code.length !== 6}>
            Verify
          </SubmitButton>
        </Form>
      )}
    </Dialog>
  );
}
