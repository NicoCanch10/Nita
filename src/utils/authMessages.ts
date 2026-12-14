export type SupportedAuthLanguage = 'es' | 'ca' | 'en' | 'pt' | 'fr' | 'it' | 'de';

export interface AuthMessages {
  // Backend error mapper messages
  errNetworkServer: string;
  errOperationNotAllowed: string;
  errRequiresRecentLogin: string;
  errActionCodeExpiredOrInvalid: string;
  errCurrentPasswordIncorrect: string;
  errInvalidCredentials: string;
  errSessionRevoked: string;
  errInvalidCustomToken: string;
  errTooManyRequests: string;
  errEmailAlreadyInUseLink: string;
  errAccountAlreadyInUse: string;
  errWeakPasswordPolicy: string;
  errInvalidEmailFormat: string;
  errInvalidUsernameFormat: string;
  errAppCheckAntiBots: string;
  errUnauthenticatedRevoked: string;
  errFailedPrecondition: string;
  errPermissionDeniedPasswordOnly: string;
  errInvalidArgumentFallback: string;
  errAbortedConflict: string;
  errInternalGeneric: string;

  // Username validation
  usernameEmpty: string;
  usernameTooShort: string;
  usernameTooLong: string;
  usernameInvalidChars: string;

  // Recovery email validation
  emailEmpty: string;
  emailTooLong: string;
  emailSyntheticRejected: string;
  emailInvalid: string;

  // Password validation
  passwordEmpty: string;
  passwordTooLong: string;
  passwordTooShortTemplate: string; // {min}
  passwordNeedUppercase: string;
  passwordNeedLowercase: string;
  passwordNeedNumber: string;
  passwordNeedSymbol: string;
  passwordContainsIdentifier: string;
  passwordTrivialOrCommon: string;

  // Firebase remote password policy
  policyAtLeastCharsTemplate: string; // {min}
  policyMinRequiredFallback: string;
  policyMaxLengthExceeded: string;
  policyUppercase: string;
  policyLowercase: string;
  policyNumber: string;
  policySymbol: string;
  policySummaryTemplate: string; // {detail}
  policySummaryDetailPrefix: string;

  // Operation flow errors & neutral responses
  offlineRegister: string;
  offlineSignIn: string;
  offlineResetRequest: string;
  offlineVerifyResetCode: string;
  offlineConfirmResetCode: string;
  offlineLinkRecovery: string;
  offlineResendVerification: string;
  offlineChangePassword: string;
  offlineGoogleSignIn: string;

  createAccountFailed: string;
  validateSessionFailed: string;
  invalidUsernameFallback: string;
  invalidRecoveryEmailFallback: string;
  invalidPasswordFallback: string;
  invalidNewPasswordFallback: string;
  missingLoginPassword: string;
  missingCurrentPasswordReauth: string;
  missingCurrentPassword: string;
  currentPasswordTooLong: string;

  resetEnterEmail: string;
  resetUsernameEnteredNotEmail: string;
  resetNeutralSuccess: string;
  resetLinkInvalidOrIncomplete: string;

  mustSignInToLinkRecovery: string;
  sessionMissingCredentials: string;
  mustSignInToResendVerification: string;
  linkRecoveryEmailFirst: string;
  mustSignInToChangePassword: string;

  // Session evaluation & Google Auth messages (AuthContext)
  sessionReauthRequiredDegraded: string;
  sessionMissingPermissions: string;
  sessionExpiredOrRevoked: string;
  googleCancelled: string;
  googlePopupBlocked: string;
  googleNetworkFailed: string;
  googleUnauthorizedDomain: string;
  googleNotEnabled: string;
  googleGenericFailed: string;
}

const ES_AUTH_MESSAGES: AuthMessages = {
  errNetworkServer: 'No pudimos conectarnos con el servidor de NITA. Verifica tu conexión a internet e intenta nuevamente.',
  errOperationNotAllowed: 'El inicio de sesión con usuario y contraseña no está habilitado todavía en Firebase Authentication. Activa "Correo electrónico / contraseña" en la consola de Firebase.',
  errRequiresRecentLogin: 'Por tu seguridad, esta acción requiere que confirmes tu identidad recientemente. Vuelve a autenticarte e intenta nuevamente; tus datos locales permanecen intactos.',
  errActionCodeExpiredOrInvalid: 'El enlace de recuperación venció o ya fue utilizado. Solicita un nuevo correo de recuperación.',
  errCurrentPasswordIncorrect: 'La contraseña actual ingresada es incorrecta.',
  errInvalidCredentials: 'Usuario o contraseña incorrectos.',
  errSessionRevoked: 'Tu sesión expiró o fue revocada (ya no es válida). Por favor, vuelve a iniciar sesión.',
  errInvalidCustomToken: 'No se pudo validar la sesión segura con Firebase Authentication. Intenta iniciar sesión nuevamente.',
  errTooManyRequests: 'Demasiados intentos en poco tiempo. Espera unos minutos antes de volver a intentarlo.',
  errEmailAlreadyInUseLink: 'Ese correo ya está asociado a otra cuenta en NITA o Google. Utiliza otro correo personal.',
  errAccountAlreadyInUse: 'Ese nombre de usuario o correo ya está en uso. Por favor, elige otro o inicia sesión.',
  errWeakPasswordPolicy: 'La contraseña no cumple con la política de seguridad: usa al menos 10 caracteres combinando mayúsculas, minúsculas, números y un símbolo, sin claves comunes ni secuencias.',
  errInvalidEmailFormat: 'El correo electrónico ingresado no es válido.',
  errInvalidUsernameFormat: 'El nombre de usuario ingresado no es válido.',
  errAppCheckAntiBots: 'No pudimos completar la verificación de seguridad anti-bots. Recarga la página o desactiva temporalmente bloqueadores de scripts para Google reCAPTCHA e intenta nuevamente.',
  errUnauthenticatedRevoked: 'Tu sesión actual fue revocada o expiró. Vuelve a iniciar sesión para continuar.',
  errFailedPrecondition: 'No fue posible completar la autenticación por una inconsistencia de seguridad en la cuenta. Intenta nuevamente o contacta soporte.',
  errPermissionDeniedPasswordOnly: 'Esta operación solo está disponible para cuentas autenticadas con usuario y contraseña de NITA.',
  errInvalidArgumentFallback: 'Los datos ingresados no son válidos.',
  errAbortedConflict: 'La operación fue interrumpida por un cambio simultáneo en la cuenta. Intenta nuevamente.',
  errInternalGeneric: 'No se pudo completar la operación de autenticación. Intenta nuevamente.',

  usernameEmpty: 'Por favor, ingresa un nombre de usuario.',
  usernameTooShort: 'El nombre de usuario debe tener al menos 3 caracteres.',
  usernameTooLong: 'El nombre de usuario no puede tener más de 25 caracteres.',
  usernameInvalidChars: 'El nombre de usuario solo puede contener letras, números, guiones y puntos.',

  emailEmpty: 'Por favor, ingresa un correo electrónico.',
  emailTooLong: 'El correo electrónico excede la longitud máxima permitida.',
  emailSyntheticRejected: 'Ingresa un correo electrónico personal real para poder recibir enlaces de recuperación.',
  emailInvalid: 'El correo electrónico ingresado no es válido.',

  passwordEmpty: 'Por favor, ingresa una contraseña.',
  passwordTooLong: 'La contraseña excede la longitud máxima permitida.',
  passwordTooShortTemplate: 'La contraseña debe tener al menos {min} caracteres.',
  passwordNeedUppercase: 'La contraseña debe incluir al menos una letra mayúscula.',
  passwordNeedLowercase: 'La contraseña debe incluir al menos una letra minúscula.',
  passwordNeedNumber: 'La contraseña debe incluir al menos un número.',
  passwordNeedSymbol: 'La contraseña debe incluir al menos un símbolo (por ejemplo: ! @ # $ % & *).',
  passwordContainsIdentifier: 'La contraseña no puede contener tu nombre de usuario ni tu correo electrónico.',
  passwordTrivialOrCommon: 'La contraseña es demasiado común o fácil de adivinar (evita claves frecuentes, secuencias como 1234 o caracteres repetidos).',

  policyAtLeastCharsTemplate: 'al menos {min} caracteres',
  policyMinRequiredFallback: 'el largo mínimo exigido',
  policyMaxLengthExceeded: 'no superar el largo máximo',
  policyUppercase: 'una letra mayúscula',
  policyLowercase: 'una letra minúscula',
  policyNumber: 'un número',
  policySymbol: 'un símbolo permitido',
  policySummaryTemplate: 'La contraseña no cumple con la política de seguridad de la cuenta{detail}.',
  policySummaryDetailPrefix: ': requiere ',

  offlineRegister: 'No hay conexión a internet. Conéctate para crear una cuenta o usa "Ingresar sin cuenta".',
  offlineSignIn: 'No hay conexión a internet. Conéctate para iniciar sesión o usa "Ingresar sin cuenta".',
  offlineResetRequest: 'No hay conexión a internet. Conéctate para solicitar la recuperación de contraseña.',
  offlineVerifyResetCode: 'No hay conexión a internet para validar el enlace de recuperación.',
  offlineConfirmResetCode: 'No hay conexión a internet para guardar la nueva contraseña.',
  offlineLinkRecovery: 'No hay conexión a internet. Necesitas conexión para vincular un correo de recuperación.',
  offlineResendVerification: 'No hay conexión a internet para reenviar la verificación.',
  offlineChangePassword: 'No hay conexión a internet. Necesitas conexión para cambiar tu contraseña.',
  offlineGoogleSignIn: 'No hay conexión a internet. Conéctate para iniciar sesión con Google o usa "Ingresar sin cuenta".',

  createAccountFailed: 'No se pudo crear la cuenta en Firebase Authentication.',
  validateSessionFailed: 'No se pudo validar la sesión en Firebase Authentication.',
  invalidUsernameFallback: 'Nombre de usuario inválido.',
  invalidRecoveryEmailFallback: 'El correo de recuperación no es válido.',
  invalidPasswordFallback: 'Contraseña inválida.',
  invalidNewPasswordFallback: 'La nueva contraseña no es válida.',
  missingLoginPassword: 'Por favor, ingresa tu contraseña.',
  missingCurrentPasswordReauth: 'Por favor, ingresa tu contraseña actual para confirmar tu identidad.',
  missingCurrentPassword: 'Por favor, ingresa tu contraseña actual.',
  currentPasswordTooLong: 'La contraseña actual excede la longitud máxima permitida.',

  resetEnterEmail: 'Ingresa el correo electrónico vinculado a tu cuenta.',
  resetUsernameEnteredNotEmail: 'Ingresaste un nombre de usuario. Para recuperar tu contraseña debes ingresar el correo de recuperación vinculado a tu cuenta. Si tu cuenta solo tiene usuario y nunca vinculaste un correo en Ajustes, no es posible enviar un enlace por correo.',
  resetNeutralSuccess: 'Si existe una cuenta asociada a ese correo electrónico, recibirás un enlace para restablecer tu contraseña en unos minutos. Revisa también tu carpeta de spam.',
  resetLinkInvalidOrIncomplete: 'El enlace de recuperación no es válido o está incompleto.',

  mustSignInToLinkRecovery: 'Debes iniciar sesión con una cuenta de usuario y contraseña NITA para vincular un correo de recuperación.',
  sessionMissingCredentials: 'Tu sesión actual no tiene credenciales válidas para esta operación. Vuelve a iniciar sesión.',
  mustSignInToResendVerification: 'Debes iniciar sesión para reenviar el correo de verificación.',
  linkRecoveryEmailFirst: 'Primero vincula un correo electrónico real de recuperación.',
  mustSignInToChangePassword: 'Debes iniciar sesión con una cuenta de usuario y contraseña NITA para cambiar tu clave.',

  sessionReauthRequiredDegraded: 'Por tu seguridad, esta acción requiere que confirmes tu identidad recientemente. Tus datos locales se mantienen a salvo.',
  sessionMissingPermissions: 'Tu sesión no contiene los permisos requeridos. Por favor, inicia sesión nuevamente.',
  sessionExpiredOrRevoked: 'Tu sesión expiró o fue revocada (por ejemplo, tras un cambio de contraseña). Por favor, vuelve a iniciar sesión.',

  googleCancelled: 'Se canceló el inicio de sesión con Google.',
  googlePopupBlocked: 'El navegador bloqueó la ventana emergente de Google. Permite las ventanas emergentes e intenta nuevamente.',
  googleNetworkFailed: 'Error de conexión al intentar acceder con Google. Verifica tu internet e intenta nuevamente.',
  googleUnauthorizedDomain: 'Este dominio no está autorizado para iniciar sesión con Google en Firebase Auth.',
  googleNotEnabled: 'El proveedor de Google no está habilitado en la configuración de Firebase Authentication.',
  googleGenericFailed: 'No se pudo iniciar sesión con Google.',
};

const EN_AUTH_MESSAGES: AuthMessages = {
  errNetworkServer: 'Could not connect to the NITA server. Check your internet connection and try again.',
  errOperationNotAllowed: 'Username and password sign-in is not enabled yet in Firebase Authentication. Enable Email/Password in the Firebase Console.',
  errRequiresRecentLogin: 'For your security, this action requires recent authentication. Sign in again and retry; your local data remains safe.',
  errActionCodeExpiredOrInvalid: 'This recovery link has expired or has already been used. Request a new recovery email.',
  errCurrentPasswordIncorrect: 'The current password you entered is incorrect.',
  errInvalidCredentials: 'Incorrect username or password.',
  errSessionRevoked: 'Your session has expired or been revoked. Please sign in again.',
  errInvalidCustomToken: 'Could not validate the secure session with Firebase Authentication. Please sign in again.',
  errTooManyRequests: 'Too many attempts in a short time. Wait a few minutes before trying again.',
  errEmailAlreadyInUseLink: 'That email is already associated with another NITA or Google account. Please use a different personal email.',
  errAccountAlreadyInUse: 'That username or email is already in use. Please choose another or sign in.',
  errWeakPasswordPolicy: 'Password does not meet the security policy: use at least 10 characters combining uppercase, lowercase, numbers, and a symbol, avoiding common passwords or sequences.',
  errInvalidEmailFormat: 'The email address entered is not valid.',
  errInvalidUsernameFormat: 'The username entered is not valid.',
  errAppCheckAntiBots: 'Could not complete anti-bot security verification. Reload the page or temporarily disable script blockers for Google reCAPTCHA and try again.',
  errUnauthenticatedRevoked: 'Your current session expired or was revoked. Please sign in again to continue.',
  errFailedPrecondition: 'Authentication could not be completed due to an account security state mismatch. Please try again or contact support.',
  errPermissionDeniedPasswordOnly: 'This operation is only available for accounts signed in with a NITA username and password.',
  errInvalidArgumentFallback: 'The entered information is not valid.',
  errAbortedConflict: 'The operation was interrupted by a concurrent change to the account. Please try again.',
  errInternalGeneric: 'Could not complete the authentication operation. Please try again.',

  usernameEmpty: 'Please enter a username.',
  usernameTooShort: 'Username must be at least 3 characters long.',
  usernameTooLong: 'Username cannot exceed 25 characters.',
  usernameInvalidChars: 'Username can only contain letters, numbers, hyphens, underscores, and dots.',

  emailEmpty: 'Please enter an email address.',
  emailTooLong: 'Email address exceeds the maximum allowed length.',
  emailSyntheticRejected: 'Please enter a real personal email address to receive recovery links.',
  emailInvalid: 'The email address entered is not valid.',

  passwordEmpty: 'Please enter a password.',
  passwordTooLong: 'Password exceeds the maximum allowed length.',
  passwordTooShortTemplate: 'Password must be at least {min} characters long.',
  passwordNeedUppercase: 'Password must include at least one uppercase letter.',
  passwordNeedLowercase: 'Password must include at least one lowercase letter.',
  passwordNeedNumber: 'Password must include at least one number.',
  passwordNeedSymbol: 'Password must include at least one symbol (e.g., ! @ # $ % & *).',
  passwordContainsIdentifier: 'Password cannot contain your username or email address.',
  passwordTrivialOrCommon: 'Password is too common or easy to guess (avoid frequent passwords, sequences like 1234, or repeated characters).',

  policyAtLeastCharsTemplate: 'at least {min} characters',
  policyMinRequiredFallback: 'the required minimum length',
  policyMaxLengthExceeded: 'not exceeding the maximum length',
  policyUppercase: 'an uppercase letter',
  policyLowercase: 'a lowercase letter',
  policyNumber: 'a number',
  policySymbol: 'an allowed symbol',
  policySummaryTemplate: 'Password does not meet the account security policy{detail}.',
  policySummaryDetailPrefix: ': requires ',

  offlineRegister: 'No internet connection. Connect to create an account or use "Continue without account".',
  offlineSignIn: 'No internet connection. Connect to sign in or use "Continue without account".',
  offlineResetRequest: 'No internet connection. Connect to request a password reset.',
  offlineVerifyResetCode: 'No internet connection to validate the recovery link.',
  offlineConfirmResetCode: 'No internet connection to save your new password.',
  offlineLinkRecovery: 'No internet connection. Connection is required to link a recovery email.',
  offlineResendVerification: 'No internet connection to resend verification.',
  offlineChangePassword: 'No internet connection. Connection is required to change your password.',
  offlineGoogleSignIn: 'No internet connection. Connect to sign in with Google or use "Continue without account".',

  createAccountFailed: 'Could not create the account in Firebase Authentication.',
  validateSessionFailed: 'Could not validate the session in Firebase Authentication.',
  invalidUsernameFallback: 'Invalid username.',
  invalidRecoveryEmailFallback: 'The recovery email is not valid.',
  invalidPasswordFallback: 'Invalid password.',
  invalidNewPasswordFallback: 'The new password is not valid.',
  missingLoginPassword: 'Please enter your password.',
  missingCurrentPasswordReauth: 'Please enter your current password to confirm your identity.',
  missingCurrentPassword: 'Please enter your current password.',
  currentPasswordTooLong: 'The current password exceeds the maximum allowed length.',

  resetEnterEmail: 'Enter the email address linked to your account.',
  resetUsernameEnteredNotEmail: 'You entered a username. To reset your password, enter the recovery email linked to your account. If your account only has a username and you never linked an email in Settings, a reset email cannot be sent.',
  resetNeutralSuccess: 'If an account is associated with that email address, you will receive a password reset link within a few minutes. Please also check your spam folder.',
  resetLinkInvalidOrIncomplete: 'The recovery link is invalid or incomplete.',

  mustSignInToLinkRecovery: 'You must be signed in with a NITA username/password account to link a recovery email.',
  sessionMissingCredentials: 'Your current session does not have valid credentials for this action. Please sign in again.',
  mustSignInToResendVerification: 'You must be signed in to resend the verification email.',
  linkRecoveryEmailFirst: 'Link a real recovery email address first.',
  mustSignInToChangePassword: 'You must be signed in with a NITA username/password account to change your password.',

  sessionReauthRequiredDegraded: 'For your security, this action requires recent identity confirmation. Your local data remains safe.',
  sessionMissingPermissions: 'Your session is missing required permissions. Please sign in again.',
  sessionExpiredOrRevoked: 'Your session expired or was revoked (for example, after a password change). Please sign in again.',

  googleCancelled: 'Google sign-in was cancelled.',
  googlePopupBlocked: 'Your browser blocked the Google sign-in popup. Allow popups and try again.',
  googleNetworkFailed: 'Connection error while signing in with Google. Check your internet and try again.',
  googleUnauthorizedDomain: 'This domain is not authorized for Google sign-in in Firebase Auth.',
  googleNotEnabled: 'Google sign-in provider is not enabled in Firebase Authentication settings.',
  googleGenericFailed: 'Could not sign in with Google.',
};

const CA_AUTH_MESSAGES: AuthMessages = {
  errNetworkServer: 'No ens hem pogut connectar amb el servidor de NITA. Comprova la connexió a internet i torna-ho a intentar.',
  errOperationNotAllowed: 'L\'inici de sessió amb usuari i contrasenya encara no està activat a Firebase Authentication. Activa "Correu electrònic / contrasenya" a la consola de Firebase.',
  errRequiresRecentLogin: 'Per la teva seguretat, aquesta acció requereix confirmar la teva identitat recentment. Torna a autenticar-te i prova de nou; les teves dades locals continuen intactes.',
  errActionCodeExpiredOrInvalid: 'L\'enllaç de recuperació ha caducat o ja s\'ha utilitzat. Sol·licita un nou correu de recuperació.',
  errCurrentPasswordIncorrect: 'La contrasenya actual introduïda és incorrecta.',
  errInvalidCredentials: 'Usuari o contrasenya incorrectes.',
  errSessionRevoked: 'La teva sessió ha caducat o ha estat revocada. Si us plau, torna a iniciar sessió.',
  errInvalidCustomToken: 'No s\'ha pogut validar la sessió segura amb Firebase Authentication. Torna a iniciar sessió.',
  errTooManyRequests: 'Massa intents en poc temps. Espera uns minuts abans de tornar-ho a intentar.',
  errEmailAlreadyInUseLink: 'Aquest correu ja està associat a un altre compte a NITA o Google. Utilitza un altre correu personal.',
  errAccountAlreadyInUse: 'Aquest nom d\'usuari o correu ja està en ús. Tria\'n un altre o inicia sessió.',
  errWeakPasswordPolicy: 'La contrasenya no compleix la política de seguretat: fes servir almenys 10 caràcters combinant majúscules, minúscules, números i un símbol, sense claus comunes ni seqüències.',
  errInvalidEmailFormat: 'El correu electrònic introduït no és vàlid.',
  errInvalidUsernameFormat: 'El nom d\'usuari introduït no és vàlid.',
  errAppCheckAntiBots: 'No hem pogut completar la verificació de seguretat anti-bots. Recarrega la pàgina o desactiva temporalment els bloquejadors per a Google reCAPTCHA i torna-ho a provar.',
  errUnauthenticatedRevoked: 'La teva sessió actual ha estat revocada o ha caducat. Torna a iniciar sessió per continuar.',
  errFailedPrecondition: 'No s\'ha pogut completar l\'autenticació per una inconsistència de seguretat al compte. Torna-ho a intentar o contacta amb suport.',
  errPermissionDeniedPasswordOnly: 'Aquesta operació només està disponible per a comptes autenticats amb usuari i contrasenya de NITA.',
  errInvalidArgumentFallback: 'Les dades introduïdes no són vàlides.',
  errAbortedConflict: 'L\'operació ha estat interrompuda per un canvi simultani al compte. Torna-ho a intentar.',
  errInternalGeneric: 'No s\'ha pogut completar l\'operació d\'autenticació. Torna-ho a intentar.',

  usernameEmpty: 'Si us plau, introdueix un nom d\'usuari.',
  usernameTooShort: 'El nom d\'usuari ha de tenir almenys 3 caràcters.',
  usernameTooLong: 'El nom d\'usuari no pot tenir més de 25 caràcters.',
  usernameInvalidChars: 'El nom d\'usuari només pot contenir lletres, números, guions i punts.',

  emailEmpty: 'Si us plau, introdueix un correu electrònic.',
  emailTooLong: 'El correu electrònic supera la longitud màxima permesa.',
  emailSyntheticRejected: 'Introdueix un correu electrònic personal real per poder rebre enllaços de recuperació.',
  emailInvalid: 'El correu electrònic introduït no és vàlid.',

  passwordEmpty: 'Si us plau, introdueix una contrasenya.',
  passwordTooLong: 'La contrasenya supera la longitud màxima permesa.',
  passwordTooShortTemplate: 'La contrasenya ha de tenir almenys {min} caràcters.',
  passwordNeedUppercase: 'La contrasenya ha d\'incloure almenys una lletra majúscula.',
  passwordNeedLowercase: 'La contrasenya ha d\'incloure almenys una lletra minúscula.',
  passwordNeedNumber: 'La contrasenya ha d\'incloure almenys un número.',
  passwordNeedSymbol: 'La contrasenya ha d\'incloure almenys un símbol (per exemple: ! @ # $ % & *).',
  passwordContainsIdentifier: 'La contrasenya no pot contenir el teu nom d\'usuari ni el teu correu electrònic.',
  passwordTrivialOrCommon: 'La contrasenya és massa comuna o fàcil d\'endevinar (evita claus freqüents, seqüències com 1234 o caràcters repetits).',

  policyAtLeastCharsTemplate: 'almenys {min} caràcters',
  policyMinRequiredFallback: 'la longitud mínima exigida',
  policyMaxLengthExceeded: 'no superar la longitud màxima',
  policyUppercase: 'una lletra majúscula',
  policyLowercase: 'una lletra minúscula',
  policyNumber: 'un número',
  policySymbol: 'un símbol permès',
  policySummaryTemplate: 'La contrasenya no compleix la política de seguretat del compte{detail}.',
  policySummaryDetailPrefix: ': requereix ',

  offlineRegister: 'No hi ha connexió a internet. Connecta\'t per crear un compte o usa "Entrar sense compte".',
  offlineSignIn: 'No hi ha connexió a internet. Connecta\'t per iniciar sessió o usa "Entrar sense compte".',
  offlineResetRequest: 'No hi ha connexió a internet. Connecta\'t per sol·licitar la recuperació de contrasenya.',
  offlineVerifyResetCode: 'No hi ha connexió a internet per validar l\'enllaç de recuperació.',
  offlineConfirmResetCode: 'No hi ha connexió a internet per desar la nova contrasenya.',
  offlineLinkRecovery: 'No hi ha connexió a internet. Necessites connexió per vincular un correu de recuperació.',
  offlineResendVerification: 'No hi ha connexió a internet per reenviar la verificació.',
  offlineChangePassword: 'No hi ha connexió a internet. Necessites connexió per canviar la teva contrasenya.',
  offlineGoogleSignIn: 'No hi ha connexió a internet. Connecta\'t per iniciar sessió amb Google o usa "Entrar sense compte".',

  createAccountFailed: 'No s\'ha pogut crear el compte a Firebase Authentication.',
  validateSessionFailed: 'No s\'ha pogut validar la sessió a Firebase Authentication.',
  invalidUsernameFallback: 'Nom d\'usuari no vàlid.',
  invalidRecoveryEmailFallback: 'El correu de recuperació no és vàlid.',
  invalidPasswordFallback: 'Contrasenya no vàlida.',
  invalidNewPasswordFallback: 'La nova contrasenya no és vàlida.',
  missingLoginPassword: 'Si us plau, introdueix la teva contrasenya.',
  missingCurrentPasswordReauth: 'Si us plau, introdueix la teva contrasenya actual per confirmar la teva identitat.',
  missingCurrentPassword: 'Si us plau, introdueix la teva contrasenya actual.',
  currentPasswordTooLong: 'La contrasenya actual supera la longitud màxima permesa.',

  resetEnterEmail: 'Introdueix el correu electrònic vinculat al teu compte.',
  resetUsernameEnteredNotEmail: 'Has introduït un nom d\'usuari. Per recuperar la contrasenya has d\'introduir el correu de recuperació vinculat al teu compte. Si només tens usuari i mai vas vincular un correu a Ajustaments, no és possible enviar un enllaç per correu.',
  resetNeutralSuccess: 'Si existeix un compte associat a aquest correu electrònic, rebràs un enllaç per restablir la contrasenya en uns minuts. Revisa també la carpeta de correu brossa.',
  resetLinkInvalidOrIncomplete: 'L\'enllaç de recuperació no és vàlid o està incomplet.',

  mustSignInToLinkRecovery: 'Has d\'iniciar sessió amb un compte d\'usuari i contrasenya NITA per vincular un correu de recuperació.',
  sessionMissingCredentials: 'La teva sessió actual no té credencials vàlides per a aquesta operació. Torna a iniciar sessió.',
  mustSignInToResendVerification: 'Has d\'iniciar sessió per reenviar el correu de verificació.',
  linkRecoveryEmailFirst: 'Primer vincula un correu electrònic real de recuperació.',
  mustSignInToChangePassword: 'Has d\'iniciar sessió amb un compte d\'usuari i contrasenya NITA per canviar la clau.',

  sessionReauthRequiredDegraded: 'Per la teva seguretat, aquesta acció requereix confirmar la teva identitat recentment. Les teves dades locals estan fora de perill.',
  sessionMissingPermissions: 'La teva sessió no conté els permisos requerits. Si us plau, inicia sessió de nou.',
  sessionExpiredOrRevoked: 'La teva sessió ha caducat o ha estat revocada (per exemple, després d\'un canvi de contrasenya). Si us plau, torna a iniciar sessió.',

  googleCancelled: 'S\'ha cancel·lat l\'inici de sessió amb Google.',
  googlePopupBlocked: 'El navegador ha bloquejat la finestra emergent de Google. Permet les finestres emergents i torna-ho a intentar.',
  googleNetworkFailed: 'Error de connexió en intentar accedir amb Google. Verifica la teva connexió i torna-ho a intentar.',
  googleUnauthorizedDomain: 'Aquest domini no està autoritzat per iniciar sessió amb Google a Firebase Auth.',
  googleNotEnabled: 'El proveïdor de Google no està habilitat a la configuració de Firebase Authentication.',
  googleGenericFailed: 'No s\'ha pogut iniciar sessió amb Google.',
};

const PT_AUTH_MESSAGES: AuthMessages = {
  errNetworkServer: 'Não foi possível conectar ao servidor da NITA. Verifique sua conexão com a internet e tente novamente.',
  errOperationNotAllowed: 'O login com usuário e senha ainda não está habilitado no Firebase Authentication. Ative "E-mail/senha" no console do Firebase.',
  errRequiresRecentLogin: 'Para sua segurança, esta ação exige que você confirme sua identidade recentemente. Faça login novamente e tente de novo; seus dados locais permanecem intactos.',
  errActionCodeExpiredOrInvalid: 'O link de recuperação expirou ou já foi usado. Solicite um novo e-mail de recuperação.',
  errCurrentPasswordIncorrect: 'A senha atual informada está incorreta.',
  errInvalidCredentials: 'Usuário ou senha incorretos.',
  errSessionRevoked: 'Sua sessão expirou ou foi revogada. Por favor, faça login novamente.',
  errInvalidCustomToken: 'Não foi possível validar a sessão segura com o Firebase Authentication. Faça login novamente.',
  errTooManyRequests: 'Muitas tentativas em pouco tempo. Aguarde alguns minutos antes de tentar novamente.',
  errEmailAlreadyInUseLink: 'Esse e-mail já está associado a outra conta na NITA ou no Google. Use outro e-mail pessoal.',
  errAccountAlreadyInUse: 'Esse nome de usuário ou e-mail já está em uso. Escolha outro ou faça login.',
  errWeakPasswordPolicy: 'A senha não atende à política de segurança: use pelo menos 10 caracteres combinando maiúsculas, minúsculas, números e um símbolo, sem senhas comuns ou sequências.',
  errInvalidEmailFormat: 'O e-mail informado não é válido.',
  errInvalidUsernameFormat: 'O nome de usuário informado não é válido.',
  errAppCheckAntiBots: 'Não foi possível concluir a verificação de segurança anti-bots. Recarregue a página ou desative temporariamente bloqueadores de scripts para o Google reCAPTCHA e tente novamente.',
  errUnauthenticatedRevoked: 'Sua sessão atual foi revogada ou expirou. Faça login novamente para continuar.',
  errFailedPrecondition: 'Não foi possível concluir a autenticação devido a uma inconsistência de segurança na conta. Tente novamente ou contate o suporte.',
  errPermissionDeniedPasswordOnly: 'Esta operação está disponível apenas para contas autenticadas com usuário e senha da NITA.',
  errInvalidArgumentFallback: 'Os dados informados não são válidos.',
  errAbortedConflict: 'A operação foi interrompida por uma alteração simultânea na conta. Tente novamente.',
  errInternalGeneric: 'Não foi possível concluir a operação de autenticação. Tente novamente.',

  usernameEmpty: 'Por favor, informe um nome de usuário.',
  usernameTooShort: 'O nome de usuário deve ter pelo menos 3 caracteres.',
  usernameTooLong: 'O nome de usuário não pode ter mais de 25 caracteres.',
  usernameInvalidChars: 'O nome de usuário pode conter apenas letras, números, hífens, sublinhados e pontos.',

  emailEmpty: 'Por favor, informe um e-mail.',
  emailTooLong: 'O e-mail excede o comprimento máximo permitido.',
  emailSyntheticRejected: 'Informe um e-mail pessoal real para poder receber links de recuperação.',
  emailInvalid: 'O e-mail informado não é válido.',

  passwordEmpty: 'Por favor, informe uma senha.',
  passwordTooLong: 'A senha excede o comprimento máximo permitido.',
  passwordTooShortTemplate: 'A senha deve ter pelo menos {min} caracteres.',
  passwordNeedUppercase: 'A senha deve incluir pelo menos uma letra maiúscula.',
  passwordNeedLowercase: 'A senha deve incluir pelo menos uma letra minúscula.',
  passwordNeedNumber: 'A senha deve incluir pelo menos um número.',
  passwordNeedSymbol: 'A senha deve incluir pelo menos um símbolo (por exemplo: ! @ # $ % & *).',
  passwordContainsIdentifier: 'A senha não pode conter seu nome de usuário nem seu e-mail.',
  passwordTrivialOrCommon: 'A senha é muito comum ou fácil de adivinhar (evite senhas frequentes, sequências como 1234 ou caracteres repetidos).',

  policyAtLeastCharsTemplate: 'pelo menos {min} caracteres',
  policyMinRequiredFallback: 'o comprimento mínimo exigido',
  policyMaxLengthExceeded: 'não ultrapassar o tamanho máximo',
  policyUppercase: 'uma letra maiúscula',
  policyLowercase: 'uma letra minúscula',
  policyNumber: 'um número',
  policySymbol: 'um símbolo permitido',
  policySummaryTemplate: 'A senha não atende à política de segurança da conta{detail}.',
  policySummaryDetailPrefix: ': exige ',

  offlineRegister: 'Sem conexão com a internet. Conecte-se para criar uma conta ou use "Entrar sem conta".',
  offlineSignIn: 'Sem conexão com a internet. Conecte-se para entrar ou use "Entrar sem conta".',
  offlineResetRequest: 'Sem conexão com a internet. Conecte-se para solicitar a recuperação de senha.',
  offlineVerifyResetCode: 'Sem conexão com a internet para validar o link de recuperação.',
  offlineConfirmResetCode: 'Sem conexão com a internet para salvar a nova senha.',
  offlineLinkRecovery: 'Sem conexão com a internet. É necessário estar conectado para vincular um e-mail de recuperação.',
  offlineResendVerification: 'Sem conexão com a internet para reenviar a verificação.',
  offlineChangePassword: 'Sem conexão com a internet. É necessário estar conectado para alterar sua senha.',
  offlineGoogleSignIn: 'Sem conexão com a internet. Conecte-se para entrar com o Google ou use "Entrar sem conta".',

  createAccountFailed: 'Não foi possível criar a conta no Firebase Authentication.',
  validateSessionFailed: 'Não foi possível validar a sessão no Firebase Authentication.',
  invalidUsernameFallback: 'Nome de usuário inválido.',
  invalidRecoveryEmailFallback: 'O e-mail de recuperação não é válido.',
  invalidPasswordFallback: 'Senha inválida.',
  invalidNewPasswordFallback: 'A nova senha não é válida.',
  missingLoginPassword: 'Por favor, informe sua senha.',
  missingCurrentPasswordReauth: 'Por favor, informe sua senha atual para confirmar sua identidade.',
  missingCurrentPassword: 'Por favor, informe sua senha atual.',
  currentPasswordTooLong: 'A senha atual excede o comprimento máximo permitido.',

  resetEnterEmail: 'Informe o e-mail vinculado à sua conta.',
  resetUsernameEnteredNotEmail: 'Você informou um nome de usuário. Para recuperar sua senha, informe o e-mail de recuperação vinculado à sua conta. Se sua conta possui apenas usuário e você nunca vinculou um e-mail em Configurações, não é possível enviar um link por e-mail.',
  resetNeutralSuccess: 'Se existir uma conta associada a esse e-mail, você receberá um link para redefinir sua senha em alguns minutos. Verifique também sua pasta de spam.',
  resetLinkInvalidOrIncomplete: 'O link de recuperação não é válido ou está incompleto.',

  mustSignInToLinkRecovery: 'Você precisa entrar com uma conta de usuário e senha NITA para vincular um e-mail de recuperação.',
  sessionMissingCredentials: 'Sua sessão atual não possui credenciais válidas para esta operação. Faça login novamente.',
  mustSignInToResendVerification: 'Você precisa estar conectado para reenviar o e-mail de verificação.',
  linkRecoveryEmailFirst: 'Vincule primeiro um e-mail pessoal real de recuperação.',
  mustSignInToChangePassword: 'Você precisa entrar com uma conta de usuário e senha NITA para alterar sua senha.',

  sessionReauthRequiredDegraded: 'Para sua segurança, esta ação requer confirmação recente da sua identidade. Seus dados locais permanecem seguros.',
  sessionMissingPermissions: 'Sua sessão não possui as permissões necessárias. Faça login novamente.',
  sessionExpiredOrRevoked: 'Sua sessão expirou ou foi revogada (por exemplo, após uma alteração de senha). Faça login novamente.',

  googleCancelled: 'O login com o Google foi cancelado.',
  googlePopupBlocked: 'O navegador bloqueou a janela pop-up do Google. Permita pop-ups e tente novamente.',
  googleNetworkFailed: 'Erro de conexão ao tentar entrar com o Google. Verifique sua internet e tente novamente.',
  googleUnauthorizedDomain: 'Este domínio não está autorizado para login com o Google no Firebase Auth.',
  googleNotEnabled: 'O provedor do Google não está habilitado nas configurações do Firebase Authentication.',
  googleGenericFailed: 'Não foi possível entrar com o Google.',
};

const FR_AUTH_MESSAGES: AuthMessages = {
  errNetworkServer: 'Impossible de se connecter au serveur NITA. Vérifiez votre connexion internet et réessayez.',
  errOperationNotAllowed: 'La connexion par identifiant et mot de passe n\'est pas encore activée dans Firebase Authentication. Activez « Adresse e-mail/Mot de passe » dans la console Firebase.',
  errRequiresRecentLogin: 'Pour votre sécurité, cette action nécessite une confirmation récente de votre identité. Reconnectez-vous et réessayez ; vos données locales restent intactes.',
  errActionCodeExpiredOrInvalid: 'Ce lien de récupération a expiré ou a déjà été utilisé. Demandez un nouvel e-mail de récupération.',
  errCurrentPasswordIncorrect: 'Le mot de passe actuel saisi est incorrect.',
  errInvalidCredentials: 'Identifiant ou mot de passe incorrect.',
  errSessionRevoked: 'Votre session a expiré ou a été révoquée. Veuillez vous reconnecter.',
  errInvalidCustomToken: 'Impossible de valider la session sécurisée avec Firebase Authentication. Veuillez vous reconnecter.',
  errTooManyRequests: 'Trop de tentatives en peu de temps. Patientez quelques minutes avant de réessayer.',
  errEmailAlreadyInUseLink: 'Cette adresse e-mail est déjà associée à un autre compte NITA ou Google. Utilisez une autre adresse personnelle.',
  errAccountAlreadyInUse: 'Ce nom d\'utilisateur ou cet e-mail est déjà utilisé. Choisissez-en un autre ou connectez-vous.',
  errWeakPasswordPolicy: 'Le mot de passe ne respecte pas la politique de sécurité : utilisez au moins 10 caractères combinant majuscules, minuscules, chiffres et un symbole, sans mots de passe courants ni suites.',
  errInvalidEmailFormat: 'L\'adresse e-mail saisie n\'est pas valide.',
  errInvalidUsernameFormat: 'Le nom d\'utilisateur saisi n\'est pas valide.',
  errAppCheckAntiBots: 'Impossible de terminer la vérification anti-bots. Rechargez la page ou désactivez temporairement les bloqueurs de scripts pour Google reCAPTCHA puis réessayez.',
  errUnauthenticatedRevoked: 'Votre session actuelle a été révoquée ou a expiré. Reconnectez-vous pour continuer.',
  errFailedPrecondition: 'L\'authentification n\'a pas pu être finalisée en raison d\'une incohérence de sécurité sur le compte. Réessayez ou contactez le support.',
  errPermissionDeniedPasswordOnly: 'Cette opération est uniquement disponible pour les comptes connectés avec un identifiant et un mot de passe NITA.',
  errInvalidArgumentFallback: 'Les données saisies ne sont pas valides.',
  errAbortedConflict: 'L\'opération a été interrompue par une modification simultanée du compte. Réessayez.',
  errInternalGeneric: 'Impossible de finaliser l\'opération d\'authentification. Veuillez réessayer.',

  usernameEmpty: 'Veuillez saisir un nom d\'utilisateur.',
  usernameTooShort: 'Le nom d\'utilisateur doit contenir au moins 3 caractères.',
  usernameTooLong: 'Le nom d\'utilisateur ne peut pas dépasser 25 caractères.',
  usernameInvalidChars: 'Le nom d\'utilisateur ne peut contenir que des lettres, chiffres, tirets et points.',

  emailEmpty: 'Veuillez saisir une adresse e-mail.',
  emailTooLong: 'L\'adresse e-mail dépasse la longueur maximale autorisée.',
  emailSyntheticRejected: 'Saisissez une vraie adresse e-mail personnelle pour recevoir les liens de récupération.',
  emailInvalid: 'L\'adresse e-mail saisie n\'est pas valide.',

  passwordEmpty: 'Veuillez saisir un mot de passe.',
  passwordTooLong: 'Le mot de passe dépasse la longueur maximale autorisée.',
  passwordTooShortTemplate: 'Le mot de passe doit contenir au moins {min} caractères.',
  passwordNeedUppercase: 'Le mot de passe doit contenir au moins une lettre majuscule.',
  passwordNeedLowercase: 'Le mot de passe doit contenir au moins une lettre minuscule.',
  passwordNeedNumber: 'Le mot de passe doit contenir au moins un chiffre.',
  passwordNeedSymbol: 'Le mot de passe doit contenir au moins un symbole (par exemple : ! @ # $ % & *).',
  passwordContainsIdentifier: 'Le mot de passe ne peut contenir ni votre nom d\'utilisateur ni votre adresse e-mail.',
  passwordTrivialOrCommon: 'Le mot de passe est trop courant ou facile à deviner (évitez les mots de passe fréquents, les suites comme 1234 ou les caractères répétés).',

  policyAtLeastCharsTemplate: 'au moins {min} caractères',
  policyMinRequiredFallback: 'la longueur minimale requise',
  policyMaxLengthExceeded: 'de ne pas dépasser la longueur maximale',
  policyUppercase: 'une lettre majuscule',
  policyLowercase: 'une lettre minuscule',
  policyNumber: 'un chiffre',
  policySymbol: 'un symbole autorisé',
  policySummaryTemplate: 'Le mot de passe ne respecte pas la politique de sécurité du compte{detail}.',
  policySummaryDetailPrefix: ' : requiert ',

  offlineRegister: 'Aucune connexion internet. Connectez-vous pour créer un compte ou utilisez « Continuer sans compte ».',
  offlineSignIn: 'Aucune connexion internet. Connectez-vous pour accéder à votre compte ou utilisez « Continuer sans compte ».',
  offlineResetRequest: 'Aucune connexion internet. Connectez-vous pour demander la réinitialisation du mot de passe.',
  offlineVerifyResetCode: 'Aucune connexion internet pour valider le lien de récupération.',
  offlineConfirmResetCode: 'Aucune connexion internet pour enregistrer le nouveau mot de passe.',
  offlineLinkRecovery: 'Aucune connexion internet. Une connexion est requise pour associer un e-mail de récupération.',
  offlineResendVerification: 'Aucune connexion internet pour renvoyer l\'e-mail de vérification.',
  offlineChangePassword: 'Aucune connexion internet. Une connexion est requise pour modifier votre mot de passe.',
  offlineGoogleSignIn: 'Aucune connexion internet. Connectez-vous pour utiliser Google ou choisissez « Continuer sans compte ».',

  createAccountFailed: 'Impossible de créer le compte dans Firebase Authentication.',
  validateSessionFailed: 'Impossible de valider la session dans Firebase Authentication.',
  invalidUsernameFallback: 'Nom d\'utilisateur invalide.',
  invalidRecoveryEmailFallback: 'L\'e-mail de récupération n\'est pas valide.',
  invalidPasswordFallback: 'Mot de passe invalide.',
  invalidNewPasswordFallback: 'Le nouveau mot de passe n\'est pas valide.',
  missingLoginPassword: 'Veuillez saisir votre mot de passe.',
  missingCurrentPasswordReauth: 'Veuillez saisir votre mot de passe actuel pour confirmer votre identité.',
  missingCurrentPassword: 'Veuillez saisir votre mot de passe actuel.',
  currentPasswordTooLong: 'Le mot de passe actuel dépasse la longueur maximale autorisée.',

  resetEnterEmail: 'Saisissez l\'adresse e-mail associée à votre compte.',
  resetUsernameEnteredNotEmail: 'Vous avez saisi un nom d\'utilisateur. Pour réinitialiser votre mot de passe, saisissez l\'adresse e-mail de récupération associée à votre compte. Si votre compte n\'a qu\'un identifiant sans e-mail lié dans les Paramètres, aucun lien ne peut être envoyé.',
  resetNeutralSuccess: 'Si un compte est associé à cette adresse e-mail, vous recevrez un lien de réinitialisation dans quelques minutes. Vérifiez également votre dossier spam.',
  resetLinkInvalidOrIncomplete: 'Le lien de récupération est invalide ou incomplet.',

  mustSignInToLinkRecovery: 'Vous devez être connecté avec un compte NITA (identifiant/mot de passe) pour associer un e-mail de récupération.',
  sessionMissingCredentials: 'Votre session actuelle ne dispose pas d\'identifiants valides pour cette action. Reconnectez-vous.',
  mustSignInToResendVerification: 'Vous devez être connecté pour renvoyer l\'e-mail de vérification.',
  linkRecoveryEmailFirst: 'Associez d\'abord une véritable adresse e-mail de récupération.',
  mustSignInToChangePassword: 'Vous devez être connecté avec un compte NITA (identifiant/mot de passe) pour changer votre mot de passe.',

  sessionReauthRequiredDegraded: 'Pour votre sécurité, cette action nécessite une confirmation récente de votre identité. Vos données locales restent en sécurité.',
  sessionMissingPermissions: 'Votre session ne contient pas les autorisations requises. Veuillez vous reconnecter.',
  sessionExpiredOrRevoked: 'Votre session a expiré ou a été révoquée (par exemple après un changement de mot de passe). Veuillez vous reconnecter.',

  googleCancelled: 'La connexion avec Google a été annulée.',
  googlePopupBlocked: 'Le navigateur a bloqué la fenêtre contextuelle Google. Autorisez les pop-ups et réessayez.',
  googleNetworkFailed: 'Erreur de connexion lors de l\'accès avec Google. Vérifiez votre connexion et réessayez.',
  googleUnauthorizedDomain: 'Ce domaine n\'est pas autorisé pour la connexion Google dans Firebase Auth.',
  googleNotEnabled: 'Le fournisseur Google n\'est pas activé dans les paramètres de Firebase Authentication.',
  googleGenericFailed: 'Impossible de se connecter avec Google.',
};

const IT_AUTH_MESSAGES: AuthMessages = {
  errNetworkServer: 'Impossibile connettersi al server NITA. Verifica la connessione internet e riprova.',
  errOperationNotAllowed: 'L\'accesso con nome utente e password non è ancora abilitato in Firebase Authentication. Attiva "Email/Password" nella console di Firebase.',
  errRequiresRecentLogin: 'Per la tua sicurezza, questa azione richiede una conferma recente della tua identità. Accedi di nuovo e riprova; i tuoi dati locali restano al sicuro.',
  errActionCodeExpiredOrInvalid: 'Il link di recupero è scaduto o è già stato utilizzato. Richiedi una nuova email di recupero.',
  errCurrentPasswordIncorrect: 'La password attuale inserita non è corretta.',
  errInvalidCredentials: 'Nome utente o password non corretti.',
  errSessionRevoked: 'La tua sessione è scaduta o è stata revocata. Effettua nuovamente l\'accesso.',
  errInvalidCustomToken: 'Impossibile validare la sessione sicura con Firebase Authentication. Accedi di nuovo.',
  errTooManyRequests: 'Troppi tentativi in poco tempo. Attendi qualche minuto prima di riprovare.',
  errEmailAlreadyInUseLink: 'Questa email è già associata a un altro account NITA o Google. Usa un altro indirizzo email personale.',
  errAccountAlreadyInUse: 'Questo nome utente o email è già in uso. Scegline un altro o accedi.',
  errWeakPasswordPolicy: 'La password non rispetta la politica di sicurezza: usa almeno 10 caratteri combinando maiuscole, minuscole, numeri e un simbolo, senza password comuni o sequenze.',
  errInvalidEmailFormat: 'L\'indirizzo email inserito non è valido.',
  errInvalidUsernameFormat: 'Il nome utente inserito non è valido.',
  errAppCheckAntiBots: 'Impossibile completare la verifica di sicurezza anti-bot. Ricarica la pagina o disattiva temporaneamente i blocchi per Google reCAPTCHA e riprova.',
  errUnauthenticatedRevoked: 'La sessione attuale è stata revocata o è scaduta. Accedi di nuovo per continuare.',
  errFailedPrecondition: 'Impossibile completare l\'autenticazione per un\'incongruenza di sicurezza sull\'account. Riprova o contatta il supporto.',
  errPermissionDeniedPasswordOnly: 'Questa operazione è disponibile solo per account autenticati con nome utente e password NITA.',
  errInvalidArgumentFallback: 'I dati inseriti non sono validi.',
  errAbortedConflict: 'L\'operazione è stata interrotta da una modifica simultanea all\'account. Riprova.',
  errInternalGeneric: 'Impossibile completare l\'operazione di autenticazione. Riprova.',

  usernameEmpty: 'Inserisci un nome utente.',
  usernameTooShort: 'Il nome utente deve contenere almeno 3 caratteri.',
  usernameTooLong: 'Il nome utente non può superare i 25 caratteri.',
  usernameInvalidChars: 'Il nome utente può contenere solo lettere, numeri, trattini e punti.',

  emailEmpty: 'Inserisci un indirizzo email.',
  emailTooLong: 'L\'indirizzo email supera la lunghezza massima consentita.',
  emailSyntheticRejected: 'Inserisci un indirizzo email personale reale per ricevere i link di recupero.',
  emailInvalid: 'L\'indirizzo email inserito non è valido.',

  passwordEmpty: 'Inserisci una password.',
  passwordTooLong: 'La password supera la lunghezza massima consentita.',
  passwordTooShortTemplate: 'La password deve contenere almeno {min} caratteri.',
  passwordNeedUppercase: 'La password deve includere almeno una lettera maiuscola.',
  passwordNeedLowercase: 'La password deve includere almeno una lettera minuscola.',
  passwordNeedNumber: 'La password deve includere almeno un numero.',
  passwordNeedSymbol: 'La password deve includere almeno un simbolo (es. ! @ # $ % & *).',
  passwordContainsIdentifier: 'La password non può contenere il tuo nome utente né la tua email.',
  passwordTrivialOrCommon: 'La password è troppo comune o facile da indovinare (evita parole frequenti, sequenze come 1234 o caratteri ripetuti).',

  policyAtLeastCharsTemplate: 'almeno {min} caratteri',
  policyMinRequiredFallback: 'la lunghezza minima richiesta',
  policyMaxLengthExceeded: 'di non superare la lunghezza massima',
  policyUppercase: 'una lettera maiuscola',
  policyLowercase: 'una lettera minuscola',
  policyNumber: 'un numero',
  policySymbol: 'un simbolo consentito',
  policySummaryTemplate: 'La password non soddisfa la politica di sicurezza dell\'account{detail}.',
  policySummaryDetailPrefix: ': richiede ',

  offlineRegister: 'Nessuna connessione internet. Connettiti per creare un account o usa "Continua senza account".',
  offlineSignIn: 'Nessuna connessione internet. Connettiti per accedere o usa "Continua senza account".',
  offlineResetRequest: 'Nessuna connessione internet. Connettiti per richiedere il recupero della password.',
  offlineVerifyResetCode: 'Nessuna connessione internet per verificare il link di recupero.',
  offlineConfirmResetCode: 'Nessuna connessione internet per salvare la nuova password.',
  offlineLinkRecovery: 'Nessuna connessione internet. Serve connessione per associare un\'email di recupero.',
  offlineResendVerification: 'Nessuna connessione internet per inviare nuovamente la verifica.',
  offlineChangePassword: 'Nessuna connessione internet. Serve connessione per cambiare la password.',
  offlineGoogleSignIn: 'Nessuna connessione internet. Connettiti per accedere con Google o usa "Continua senza account".',

  createAccountFailed: 'Impossibile creare l\'account in Firebase Authentication.',
  validateSessionFailed: 'Impossibile validare la sessione in Firebase Authentication.',
  invalidUsernameFallback: 'Nome utente non valido.',
  invalidRecoveryEmailFallback: 'L\'email di recupero non è valida.',
  invalidPasswordFallback: 'Password non valida.',
  invalidNewPasswordFallback: 'La nuova password non è valida.',
  missingLoginPassword: 'Inserisci la tua password.',
  missingCurrentPasswordReauth: 'Inserisci la password attuale per confermare la tua identità.',
  missingCurrentPassword: 'Inserisci la password attuale.',
  currentPasswordTooLong: 'La password attuale supera la lunghezza massima consentita.',

  resetEnterEmail: 'Inserisci l\'indirizzo email associato al tuo account.',
  resetUsernameEnteredNotEmail: 'Hai inserito un nome utente. Per recuperare la password inserisci l\'email di recupero associata al tuo account. Se il tuo account ha solo un nome utente e non hai mai collegato un\'email nelle Impostazioni, non è possibile inviare un link.',
  resetNeutralSuccess: 'Se esiste un account associato a quell\'indirizzo email, riceverai un link per reimpostare la password entro pochi minuti. Controlla anche la cartella spam.',
  resetLinkInvalidOrIncomplete: 'Il link di recupero non è valido o è incompleto.',

  mustSignInToLinkRecovery: 'Devi accedere con un account NITA (nome utente e password) per associare un\'email di recupero.',
  sessionMissingCredentials: 'La tua sessione attuale non ha credenziali valide per questa operazione. Accedi di nuovo.',
  mustSignInToResendVerification: 'Devi effettuare l\'accesso per inviare nuovamente l\'email di verifica.',
  linkRecoveryEmailFirst: 'Associa prima un indirizzo email di recupero reale.',
  mustSignInToChangePassword: 'Devi accedere con un account NITA (nome utente e password) per cambiare la password.',

  sessionReauthRequiredDegraded: 'Per la tua sicurezza, questa azione richiede una conferma recente della tua identità. I tuoi dati locali sono al sicuro.',
  sessionMissingPermissions: 'La tua sessione non dispone dei permessi richiesti. Accedi di nuovo.',
  sessionExpiredOrRevoked: 'La tua sessione è scaduta o è stata revocata (ad esempio dopo un cambio password). Accedi di nuovo.',

  googleCancelled: 'Accesso con Google annullato.',
  googlePopupBlocked: 'Il browser ha bloccato il pop-up di Google. Consenti i pop-up e riprova.',
  googleNetworkFailed: 'Errore di connessione durante l\'accesso con Google. Controlla internet e riprova.',
  googleUnauthorizedDomain: 'Questo dominio non è autorizzato per l\'accesso con Google in Firebase Auth.',
  googleNotEnabled: 'Il provider Google non è abilitato nelle impostazioni di Firebase Authentication.',
  googleGenericFailed: 'Impossibile accedere con Google.',
};

const DE_AUTH_MESSAGES: AuthMessages = {
  errNetworkServer: 'Verbindung zum NITA-Server fehlgeschlagen. Überprüfe deine Internetverbindung und versuche es erneut.',
  errOperationNotAllowed: 'Die Anmeldung mit Benutzername und Passwort ist in Firebase Authentication noch nicht aktiviert. Aktiviere „E-Mail/Passwort“ in der Firebase Console.',
  errRequiresRecentLogin: 'Zu deiner Sicherheit erfordert diese Aktion eine erneute Bestätigung deiner Identität. Melde dich erneut an und versuche es noch einmal; deine lokalen Daten bleiben geschützt.',
  errActionCodeExpiredOrInvalid: 'Der Wiederherstellungslink ist abgelaufen oder wurde bereits verwendet. Fordere eine neue Wiederherstellungs-E-Mail an.',
  errCurrentPasswordIncorrect: 'Das eingegebene aktuelle Passwort ist falsch.',
  errInvalidCredentials: 'Benutzername oder Passwort falsch.',
  errSessionRevoked: 'Deine Sitzung ist abgelaufen oder wurde widerrufen. Bitte melde dich erneut an.',
  errInvalidCustomToken: 'Die sichere Sitzung konnte mit Firebase Authentication nicht bestätigt werden. Bitte melde dich erneut an.',
  errTooManyRequests: 'Zu viele Versuche in kurzer Zeit. Bitte warte einige Minuten, bevor du es erneut versuchst.',
  errEmailAlreadyInUseLink: 'Diese E-Mail-Adresse wird bereits von einem anderen NITA- oder Google-Konto verwendet. Bitte nutze eine andere persönliche E-Mail.',
  errAccountAlreadyInUse: 'Dieser Benutzername oder diese E-Mail wird bereits verwendet. Wähle etwas anderes oder melde dich an.',
  errWeakPasswordPolicy: 'Das Passwort erfüllt nicht die Sicherheitsrichtlinie: Verwende mindestens 10 Zeichen mit Groß-, Kleinbuchstaben, Ziffern und einem Sonderzeichen, ohne gängige Passwörter oder Folgen.',
  errInvalidEmailFormat: 'Die eingegebene E-Mail-Adresse ist ungültig.',
  errInvalidUsernameFormat: 'Der eingegebene Benutzername ist ungültig.',
  errAppCheckAntiBots: 'Die Anti-Bot-Sicherheitsprüfung konnte nicht abgeschlossen werden. Lade die Seite neu oder deaktiviere vorübergehend Script-Blocker für Google reCAPTCHA.',
  errUnauthenticatedRevoked: 'Deine aktuelle Sitzung wurde widerrufen oder ist abgelaufen. Bitte melde dich erneut an.',
  errFailedPrecondition: 'Die Authentifizierung konnte wegen eines Sicherheitskonflikts im Konto nicht abgeschlossen werden. Bitte versuche es erneut.',
  errPermissionDeniedPasswordOnly: 'Diese Aktion ist nur für Konten verfügbar, die mit NITA-Benutzername und Passwort angemeldet sind.',
  errInvalidArgumentFallback: 'Die eingegebenen Daten sind ungültig.',
  errAbortedConflict: 'Der Vorgang wurde durch eine gleichzeitige Kontoänderung unterbrochen. Bitte versuche es erneut.',
  errInternalGeneric: 'Die Authentifizierung konnte nicht abgeschlossen werden. Bitte versuche es erneut.',

  usernameEmpty: 'Bitte gib einen Benutzernamen ein.',
  usernameTooShort: 'Der Benutzername muss mindestens 3 Zeichen lang sein.',
  usernameTooLong: 'Der Benutzername darf maximal 25 Zeichen lang sein.',
  usernameInvalidChars: 'Der Benutzername darf nur Buchstaben, Ziffern, Bindestriche, Unterstriche und Punkte enthalten.',

  emailEmpty: 'Bitte gib eine E-Mail-Adresse ein.',
  emailTooLong: 'Die E-Mail-Adresse überschreitet die maximal zulässige Länge.',
  emailSyntheticRejected: 'Gib eine echte persönliche E-Mail-Adresse ein, um Wiederherstellungslinks zu erhalten.',
  emailInvalid: 'Die eingegebene E-Mail-Adresse ist ungültig.',

  passwordEmpty: 'Bitte gib ein Passwort ein.',
  passwordTooLong: 'Das Passwort überschreitet die maximal zulässige Länge.',
  passwordTooShortTemplate: 'Das Passwort muss mindestens {min} Zeichen lang sein.',
  passwordNeedUppercase: 'Das Passwort muss mindestens einen Großbuchstaben enthalten.',
  passwordNeedLowercase: 'Das Passwort muss mindestens einen Kleinbuchstaben enthalten.',
  passwordNeedNumber: 'Das Passwort muss mindestens eine Ziffer enthalten.',
  passwordNeedSymbol: 'Das Passwort muss mindestens ein Sonderzeichen enthalten (z. B. ! @ # $ % & *).',
  passwordContainsIdentifier: 'Das Passwort darf weder deinen Benutzernamen noch deine E-Mail-Adresse enthalten.',
  passwordTrivialOrCommon: 'Das Passwort ist zu häufig oder leicht zu erraten (vermeide bekannte Wörter, Folgen wie 1234 oder wiederholte Zeichen).',

  policyAtLeastCharsTemplate: 'mindestens {min} Zeichen',
  policyMinRequiredFallback: 'die erforderliche Mindestlänge',
  policyMaxLengthExceeded: 'maximale Länge nicht überschreiten',
  policyUppercase: 'einen Großbuchstaben',
  policyLowercase: 'einen Kleinbuchstaben',
  policyNumber: 'eine Ziffer',
  policySymbol: 'ein zulässiges Sonderzeichen',
  policySummaryTemplate: 'Das Passwort erfüllt nicht die Sicherheitsrichtlinien des Kontos{detail}.',
  policySummaryDetailPrefix: ': erforderlich sind ',

  offlineRegister: 'Keine Internetverbindung. Verbinde dich, um ein Konto zu erstellen, oder nutze „Ohne Konto fortfahren“.',
  offlineSignIn: 'Keine Internetverbindung. Verbinde dich, um dich anzumelden, oder nutze „Ohne Konto fortfahren“.',
  offlineResetRequest: 'Keine Internetverbindung. Verbinde dich, um ein neues Passwort anzufordern.',
  offlineVerifyResetCode: 'Keine Internetverbindung, um den Wiederherstellungslink zu prüfen.',
  offlineConfirmResetCode: 'Keine Internetverbindung, um das neue Passwort zu speichern.',
  offlineLinkRecovery: 'Keine Internetverbindung. Zum Verknüpfen einer Wiederherstellungs-E-Mail ist eine Verbindung erforderlich.',
  offlineResendVerification: 'Keine Internetverbindung, um die Bestätigung erneut zu senden.',
  offlineChangePassword: 'Keine Internetverbindung. Zum Ändern deines Passworts ist eine Verbindung erforderlich.',
  offlineGoogleSignIn: 'Keine Internetverbindung. Verbinde dich, um dich mit Google anzumelden, oder nutze „Ohne Konto fortfahren“.',

  createAccountFailed: 'Konto konnte in Firebase Authentication nicht erstellt werden.',
  validateSessionFailed: 'Sitzung konnte in Firebase Authentication nicht bestätigt werden.',
  invalidUsernameFallback: 'Ungültiger Benutzername.',
  invalidRecoveryEmailFallback: 'Die Wiederherstellungs-E-Mail ist ungültig.',
  invalidPasswordFallback: 'Ungültiges Passwort.',
  invalidNewPasswordFallback: 'Das neue Passwort ist ungültig.',
  missingLoginPassword: 'Bitte gib dein Passwort ein.',
  missingCurrentPasswordReauth: 'Bitte gib dein aktuelles Passwort zur Bestätigung deiner Identität ein.',
  missingCurrentPassword: 'Bitte gib dein aktuelles Passwort ein.',
  currentPasswordTooLong: 'Das aktuelle Passwort überschreitet die maximal zulässige Länge.',

  resetEnterEmail: 'Gib die mit deinem Konto verknüpfte E-Mail-Adresse ein.',
  resetUsernameEnteredNotEmail: 'Du hast einen Benutzernamen eingegeben. Um dein Passwort zurückzusetzen, gib die mit deinem Konto verknüpfte Wiederherstellungs-E-Mail ein. Wenn dein Konto nur einen Benutzernamen hat und du in den Einstellungen nie eine E-Mail verknüpft hast, kann kein Link gesendet werden.',
  resetNeutralSuccess: 'Falls ein Konto mit dieser E-Mail-Adresse verknüpft ist, erhältst du in wenigen Minuten einen Link zum Zurücksetzen deines Passworts. Prüfe bitte auch deinen Spam-Ordner.',
  resetLinkInvalidOrIncomplete: 'Der Wiederherstellungslink ist ungültig oder unvollständig.',

  mustSignInToLinkRecovery: 'Du musst mit einem NITA-Konto (Benutzername und Passwort) angemeldet sein, um eine Wiederherstellungs-E-Mail zu verknüpfen.',
  sessionMissingCredentials: 'Deine aktuelle Sitzung enthält keine gültigen Anmeldeinformationen für diese Aktion. Bitte melde dich erneut an.',
  mustSignInToResendVerification: 'Du musst angemeldet sein, um die Bestätigungs-E-Mail erneut zu senden.',
  linkRecoveryEmailFirst: 'Verknüpfe zuerst eine echte persönliche Wiederherstellungs-E-Mail-Adresse.',
  mustSignInToChangePassword: 'Du musst mit einem NITA-Konto (Benutzername und Passwort) angemeldet sein, um dein Passwort zu ändern.',

  sessionReauthRequiredDegraded: 'Zu deiner Sicherheit erfordert diese Aktion eine kürzliche Identitätsbestätigung. Deine lokalen Daten bleiben geschützt.',
  sessionMissingPermissions: 'Deine Sitzung verfügt nicht über die erforderlichen Berechtigungen. Bitte melde dich erneut an.',
  sessionExpiredOrRevoked: 'Deine Sitzung ist abgelaufen oder wurde widerrufen (z. B. nach einer Passwortänderung). Bitte melde dich erneut an.',

  googleCancelled: 'Anmeldung mit Google wurde abgebrochen.',
  googlePopupBlocked: 'Der Browser hat das Google-Popup-Fenster blockiert. Erlaube Pop-ups und versuche es erneut.',
  googleNetworkFailed: 'Verbindungsfehler beim Anmelden mit Google. Überprüfe dein Internet und versuche es erneut.',
  googleUnauthorizedDomain: 'Diese Domain ist in Firebase Auth nicht für die Google-Anmeldung autorisiert.',
  googleNotEnabled: 'Der Google-Anmeldeanbieter ist in den Einstellungen von Firebase Authentication nicht aktiviert.',
  googleGenericFailed: 'Anmeldung mit Google fehlgeschlagen.',
};

export const AUTH_MESSAGES_MAP: Record<SupportedAuthLanguage, AuthMessages> = {
  es: ES_AUTH_MESSAGES,
  ca: CA_AUTH_MESSAGES,
  en: EN_AUTH_MESSAGES,
  pt: PT_AUTH_MESSAGES,
  fr: FR_AUTH_MESSAGES,
  it: IT_AUTH_MESSAGES,
  de: DE_AUTH_MESSAGES,
};

export function normalizeAuthLanguage(language?: string): SupportedAuthLanguage {
  const base = typeof language === 'string' ? language.trim().toLowerCase().split(/[-_]/)[0] : '';
  if (base in AUTH_MESSAGES_MAP) {
    return base as SupportedAuthLanguage;
  }
  return 'es';
}

export function getAuthMessages(language?: string): AuthMessages {
  return AUTH_MESSAGES_MAP[normalizeAuthLanguage(language)];
}
