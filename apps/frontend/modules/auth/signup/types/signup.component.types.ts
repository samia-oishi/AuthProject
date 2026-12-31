/** The props of this module's components. */

export type SignUpFormProps = {
  /** The backend accepted the form and emailed a code to this address. */
  onAccepted: (email: string) => void;
};

export type OtpDialogProps = {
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

/** A problem shown above the form after the code window closed. */
export type SignUpProblem = { message: string; signInLink?: boolean };

export type SignUpPresenterProps = {
  /** A sign-up still waiting for its code, or null. */
  pendingEmail: string | null;
  /** The email the code window is open for, or null when it is closed. */
  dialogEmail: string | null;
  problem: SignUpProblem | null;
  /** A new key = a new, empty form. */
  formKey: number;
  onContinueVerifying: (email: string) => void;
  onAccepted: SignUpFormProps['onAccepted'];
} & Omit<OtpDialogProps, 'email'>;
