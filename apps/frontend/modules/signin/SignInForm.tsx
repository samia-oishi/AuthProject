'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { ERROR_CODES } from '@repo/contracts/constants/error-codes';
import { SignInBodySchema } from '@repo/contracts/signin/sign-in.types';
import type { SessionInfoResponse } from '@repo/contracts/signin/session-info.types';
import { isApiError } from '@/shared/api-error';
import { Alert } from '@/shared/components/Alert';
import { Form } from '@/shared/components/Form';
import { SubmitButton } from '@/shared/components/SubmitButton';
import { PasswordField } from '@/shared/components/PasswordField';
import { TextField } from '@/shared/components/TextField';
import { applyFieldErrors, errorMessage } from '@/shared/form-errors';
import { announceAuthChange } from './auth-channel';
import { SESSION_QUERY_KEY } from './use-auth';
import { signIn } from './signin.api';
import { SIGNIN_IDS } from './testids';

/** The fields the user types. returnTo comes from the URL, not from the form. */
const SignInFormSchema = SignInBodySchema.pick({ email: true, password: true });

export function SignInForm({ initialEmail, returnTo }: { initialEmail: string; returnTo: string | null }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    setError,
    reset,
    resetField,
    setFocus,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(SignInFormSchema),
    defaultValues: { email: initialEmail, password: '' },
  });

  const mutation = useMutation({
    mutationFn: signIn,
    onSuccess: (reply) => {
      // The reply already says who we are: put it in the cache so the header changes at once.
      const session: SessionInfoResponse = { user: reply.user, csrfToken: reply.csrfToken };
      queryClient.setQueryData(SESSION_QUERY_KEY, session);
      announceAuthChange('signed-in');
      reset(); // Next.js keeps this page in memory: don't leave the password in it
      router.replace(reply.redirect); // the backend checked that this is a safe page on our site
    },
    onError: (error) => {
      if (isApiError(error, ERROR_CODES.BAD_REQUEST) && applyFieldErrors(error, setError)) return;
      // Unknown email or wrong password: always the same message. Clear the password.
      setFormError(errorMessage(error));
      if (isApiError(error, ERROR_CODES.INVALID_CREDENTIALS)) {
        resetField('password');
        setFocus('password');
      }
    },
  });

  const onSubmit = handleSubmit((values) => {
    setFormError(null);
    mutation.mutate({ ...values, ...(returnTo ? { returnTo } : {}) });
  });

  return (
    <Form onSubmit={onSubmit} testId={SIGNIN_IDS.FORM}>
      {formError && (
        <Alert tone="danger" testId={SIGNIN_IDS.FORM_ERROR}>
          {formError}
        </Alert>
      )}

      <TextField
        data-testid={SIGNIN_IDS.EMAIL}
        label="Email"
        type="email"
        autoComplete="email"
        error={errors.email?.message}
        {...register('email')}
      />
      <PasswordField
        data-testid={SIGNIN_IDS.PASSWORD}
        label="Password"
        autoComplete="current-password"
        error={errors.password?.message}
        {...register('password')}
      />

      <SubmitButton pending={mutation.isPending} pendingText="Signing in…" data-testid={SIGNIN_IDS.SUBMIT}>
        Sign in
      </SubmitButton>
    </Form>
  );
}
