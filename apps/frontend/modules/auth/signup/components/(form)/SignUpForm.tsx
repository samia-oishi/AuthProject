'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import Link from 'next/link';
import { useState, useSyncExternalStore } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { ERROR_CODES } from '@repo/schema-types/constants/error-codes';
import { PASSWORD } from '@repo/schema-types/constants/variables';
import { SignUpPayloadValidationSchema } from '@repo/schema-types/signup/sign-up.types';
import { isApiError } from '@/shared/utils/error-handling';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Form } from '@/shared/components/Form';
import { SubmitButton } from '@/shared/components/SubmitButton';
import { PasswordField } from '@/shared/components/PasswordField';
import { TextAreaField } from '@/shared/components/TextAreaField';
import { TextField } from '@/shared/components/TextField';
import { ROUTES } from '@/shared/constants/routes';
import { applyFieldErrors, errorMessage } from '@/shared/utils/form-errors';
import { handleSignUp } from '../../handlers/signup.handlers';
import type { SignUpFormProps } from '../../types/signup.component.types';
import { SIGNUP_IDS } from '../../utils/testids';

/**
 * The backend's own schema (the very same file, from packages/schema-types) plus a field that only
 * exists in the browser: "confirm password". It is checked here and never sent.
 */
const SignUpFormSchema = SignUpPayloadValidationSchema.extend({ confirmPassword: z.string() }).refine(
  (values) => values.password === values.confirmPassword,
  { path: ['confirmPassword'], message: 'The passwords do not match.' },
);

/** Is the browser accepting cookies? (Read on the client only; the server assumes yes.) */
function useCookiesEnabled() {
  return useSyncExternalStore(
    () => () => {},
    () => navigator.cookieEnabled,
    () => true,
  );
}

export function SignUpForm({ onAccepted }: SignUpFormProps) {
  const cookiesEnabled = useCookiesEnabled();
  const [formError, setFormError] = useState<{ message: string; email?: string } | null>(null);

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm({ resolver: zodResolver(SignUpFormSchema) });

  const mutation = useMutation({
    mutationFn: handleSignUp,
    onSuccess: (_reply, sent) => onAccepted(sent.email),
    onError: (error, sent) => {
      if (isApiError(error, ERROR_CODES.BAD_REQUEST) && applyFieldErrors(error, setError)) return;
      if (isApiError(error, ERROR_CODES.USERNAME_TAKEN)) {
        setError('username', { type: 'server', message: error.message }, { shouldFocus: true });
        return;
      }
      if (isApiError(error, ERROR_CODES.ACCOUNT_EXISTS)) {
        setFormError({ message: error.message, email: sent.email });
        return;
      }
      setFormError({ message: errorMessage(error) });
    },
  });

  // handleSubmit runs zod first. Only valid, cleaned-up values reach this function.
  const onSubmit = handleSubmit(({ email, password, username, bio }) => {
    setFormError(null);
    mutation.mutate({ email, password, username, bio }); // confirmPassword is left out on purpose
  });

  return (
    <Form onSubmit={onSubmit} testId={SIGNUP_IDS.FORM}>
      {!cookiesEnabled && (
        <Alert variant="destructive" data-testid={SIGNUP_IDS.COOKIES_BLOCKED}>
          <AlertDescription>
            Your browser is blocking cookies. Allow cookies for this site, then reload the page to sign up.
          </AlertDescription>
        </Alert>
      )}

      {formError && (
        <Alert variant="destructive" data-testid={SIGNUP_IDS.FORM_ERROR}>
          <AlertDescription>
            <p>
              {formError.message}{' '}
              {formError.email && (
                <Link
                  href={`${ROUTES.SIGN_IN}?email=${encodeURIComponent(formError.email)}`}
                  data-testid={SIGNUP_IDS.SIGN_IN_INSTEAD}
                  className="font-medium underline"
                >
                  Sign in instead
                </Link>
              )}
            </p>
          </AlertDescription>
        </Alert>
      )}

      <TextField
        id={SIGNUP_IDS.EMAIL}
        data-testid={SIGNUP_IDS.EMAIL}
        label="Email"
        type="email"
        autoComplete="email"
        error={errors.email?.message}
        {...register('email')}
      />
      <PasswordField
        data-testid={SIGNUP_IDS.PASSWORD}
        label="Password"
        autoComplete="new-password"
        hint={`At least ${PASSWORD.MIN_LENGTH} characters. A short sentence is easy to remember.`}
        error={errors.password?.message}
        {...register('password')}
      />
      <PasswordField
        data-testid={SIGNUP_IDS.CONFIRM_PASSWORD}
        label="Confirm password"
        autoComplete="new-password"
        error={errors.confirmPassword?.message}
        {...register('confirmPassword')}
      />

      <h2 className="pt-2 text-sm font-semibold">Your profile</h2>
      <TextField
        data-testid={SIGNUP_IDS.USERNAME}
        label="Username"
        autoComplete="username"
        hint="3–30 characters: lowercase letters, numbers and _."
        error={errors.username?.message}
        {...register('username')}
      />
      <TextAreaField
        data-testid={SIGNUP_IDS.BIO}
        label="Bio (optional)"
        hint="Up to 280 characters."
        error={errors.bio?.message}
        {...register('bio')}
      />

      <SubmitButton
        pending={mutation.isPending}
        pendingText="Creating account…"
        disabled={!cookiesEnabled}
        data-testid={SIGNUP_IDS.SUBMIT}
      >
        Create account
      </SubmitButton>
    </Form>
  );
}
