import {
  EmailAuthProvider,
  GoogleAuthProvider,
  deleteUser,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import { normalizeLanguageCode } from '../utils/languages';
import { getPendingSyncQueue, savePendingSyncQueue } from '../utils/storage';

const MAX_BATCH_DELETE_SIZE = 400;

export interface DeleteAccountCopy {
  sectionTitle: string;
  openBtn: string;
  modalTitle: string;
  warningLead: string;
  itemsList: string[];
  confirmKeyword: string;
  confirmKeywordLabel: string;
  confirmKeywordPlaceholder: string;
  passwordLabel: string;
  passwordPlaceholder: string;
  googleReauthNote: string;
  offlineWarning: string;
  cancelBtn: string;
  confirmBtn: string;
  deletingBtn: string;
  errorOffline: string;
  errorKeywordMismatch: string;
  errorPasswordRequired: string;
  errorWrongPassword: string;
  errorPopupCancelled: string;
  errorRecentLogin: string;
  errorGeneric: string;
}

const DELETE_ACCOUNT_COPY: Record<string, DeleteAccountCopy> = {
  es: {
    sectionTitle: 'Zona de peligro',
    openBtn: 'Eliminar cuenta y datos',
    modalTitle: 'Eliminar cuenta definitivamente',
    warningLead: 'Esta acción es permanente y no se puede deshacer. Se borrarán:',
    itemsList: [
      'Tu perfil y configuración de cuenta.',
      'Todos los meses, ingresos, gastos fijos, diarios y frascos en la nube.',
      'Tus categorías personalizadas y datos locales de esta cuenta en este dispositivo.',
    ],
    confirmKeyword: 'ELIMINAR',
    confirmKeywordLabel: 'Escribe {keyword} para confirmar',
    confirmKeywordPlaceholder: 'ELIMINAR',
    passwordLabel: 'Contraseña actual',
    passwordPlaceholder: 'Ingresa tu contraseña actual',
    googleReauthNote: 'Al confirmar se abrirá una ventana de Google para verificar tu identidad antes de borrar tus datos.',
    offlineWarning: 'Necesitas conexión a internet y sesión activa para eliminar tu cuenta.',
    cancelBtn: 'Cancelar',
    confirmBtn: 'Eliminar definitivamente',
    deletingBtn: 'Eliminando cuenta...',
    errorOffline: 'Necesitas conexión a internet para eliminar tu cuenta y tus datos en la nube.',
    errorKeywordMismatch: 'Debes escribir {keyword} exactamente para confirmar.',
    errorPasswordRequired: 'Ingresa tu contraseña actual para confirmar la eliminación.',
    errorWrongPassword: 'La contraseña ingresada es incorrecta. No se eliminó ningún dato.',
    errorPopupCancelled: 'Se canceló la verificación con Google. No se eliminó ningún dato.',
    errorRecentLogin: 'Por seguridad, cierra sesión, vuelve a ingresar e inténtalo nuevamente.',
    errorGeneric: 'No se pudo eliminar la cuenta en este momento. Inténtalo de nuevo más tarde.',
  },
  ca: {
    sectionTitle: 'Zona de perill',
    openBtn: 'Eliminar compte i dades',
    modalTitle: 'Eliminar compte definitivament',
    warningLead: 'Aquesta acció és permanent i no es pot desfer. S’esborraran:',
    itemsList: [
      'El teu perfil i la configuració del compte.',
      'Tots els mesos, ingressos, despeses fixes, diàries i pots al núvol.',
      'Les teves categories personalitzades i dades locals d’aquest compte.',
    ],
    confirmKeyword: 'ELIMINAR',
    confirmKeywordLabel: 'Escriu {keyword} per confirmar',
    confirmKeywordPlaceholder: 'ELIMINAR',
    passwordLabel: 'Contrasenya actual',
    passwordPlaceholder: 'Introdueix la contrasenya actual',
    googleReauthNote: 'En confirmar s’obrirà una finestra de Google per verificar la teva identitat.',
    offlineWarning: 'Necessites connexió a internet i sessió activa per eliminar el compte.',
    cancelBtn: 'Cancel·lar',
    confirmBtn: 'Eliminar definitivament',
    deletingBtn: 'Eliminant compte...',
    errorOffline: 'Necessites connexió a internet per eliminar el compte i les dades al núvol.',
    errorKeywordMismatch: 'Has d’escriure {keyword} exactament per confirmar.',
    errorPasswordRequired: 'Introdueix la teva contrasenya actual per confirmar.',
    errorWrongPassword: 'La contrasenya és incorrecta. No s’ha eliminat cap dada.',
    errorPopupCancelled: 'S’ha cancel·lat la verificació amb Google. No s’ha eliminat cap dada.',
    errorRecentLogin: 'Per seguretat, tanca la sessió, torna a entrar i intenta-ho de nou.',
    errorGeneric: 'No s’ha pogut eliminar el compte ara mateix. Torna-ho a intentar.',
  },
  en: {
    sectionTitle: 'Danger zone',
    openBtn: 'Delete account and data',
    modalTitle: 'Permanently delete account',
    warningLead: 'This action is permanent and cannot be undone. The following will be removed:',
    itemsList: [
      'Your profile and account settings.',
      'All months, incomes, fixed/daily expenses, and jars stored in the cloud.',
      'Your custom categories and local data for this account on this device.',
    ],
    confirmKeyword: 'DELETE',
    confirmKeywordLabel: 'Type {keyword} to confirm',
    confirmKeywordPlaceholder: 'DELETE',
    passwordLabel: 'Current password',
    passwordPlaceholder: 'Enter your current password',
    googleReauthNote: 'When you confirm, a Google window will open to verify your identity before deleting your data.',
    offlineWarning: 'You need an active internet connection and session to delete your account.',
    cancelBtn: 'Cancel',
    confirmBtn: 'Delete permanently',
    deletingBtn: 'Deleting account...',
    errorOffline: 'You need an internet connection to delete your account and cloud data.',
    errorKeywordMismatch: 'Please type {keyword} exactly to confirm.',
    errorPasswordRequired: 'Enter your current password to confirm deletion.',
    errorWrongPassword: 'Incorrect password. No data was deleted.',
    errorPopupCancelled: 'Google verification was cancelled. No data was deleted.',
    errorRecentLogin: 'For security, please sign out, sign back in, and try again.',
    errorGeneric: 'Could not delete your account right now. Please try again later.',
  },
  pt: {
    sectionTitle: 'Zona de perigo',
    openBtn: 'Excluir conta e dados',
    modalTitle: 'Excluir conta definitivamente',
    warningLead: 'Esta ação é permanente e não pode ser desfeita. Serão apagados:',
    itemsList: [
      'Seu perfil e configurações da conta.',
      'Todos os meses, receitas, despesas fixas/diárias e frascos na nuvem.',
      'Suas categorias personalizadas e dados locais desta conta neste dispositivo.',
    ],
    confirmKeyword: 'EXCLUIR',
    confirmKeywordLabel: 'Digite {keyword} para confirmar',
    confirmKeywordPlaceholder: 'EXCLUIR',
    passwordLabel: 'Senha atual',
    passwordPlaceholder: 'Digite sua senha atual',
    googleReauthNote: 'Ao confirmar, uma janela do Google será aberta para verificar sua identidade.',
    offlineWarning: 'Você precisa de conexão com a internet e sessão ativa para excluir sua conta.',
    cancelBtn: 'Cancelar',
    confirmBtn: 'Excluir definitivamente',
    deletingBtn: 'Excluindo conta...',
    errorOffline: 'Você precisa de conexão com a internet para excluir sua conta e dados na nuvem.',
    errorKeywordMismatch: 'Digite {keyword} exatamente para confirmar.',
    errorPasswordRequired: 'Digite sua senha atual para confirmar a exclusão.',
    errorWrongPassword: 'Senha incorreta. Nenhum dado foi excluído.',
    errorPopupCancelled: 'A verificação do Google foi cancelada. Nenhum dado foi excluído.',
    errorRecentLogin: 'Por segurança, saia, entre novamente e tente de novo.',
    errorGeneric: 'Não foi possível excluir a conta agora. Tente novamente mais tarde.',
  },
  fr: {
    sectionTitle: 'Zone dangereuse',
    openBtn: 'Supprimer le compte et les données',
    modalTitle: 'Supprimer définitivement le compte',
    warningLead: 'Cette action est permanente et irréversible. Seront supprimés :',
    itemsList: [
      'Votre profil et les paramètres du compte.',
      'Tous les mois, revenus, dépenses fixes/quotidiennes et bocaux dans le cloud.',
      'Vos catégories personnalisées et les données locales de ce compte.',
    ],
    confirmKeyword: 'SUPPRIMER',
    confirmKeywordLabel: 'Tapez {keyword} pour confirmer',
    confirmKeywordPlaceholder: 'SUPPRIMER',
    passwordLabel: 'Mot de passe actuel',
    passwordPlaceholder: 'Entrez votre mot de passe actuel',
    googleReauthNote: 'Une fenêtre Google s’ouvrira pour vérifier votre identité avant la suppression.',
    offlineWarning: 'Une connexion internet et une session active sont requises pour supprimer votre compte.',
    cancelBtn: 'Annuler',
    confirmBtn: 'Supprimer définitivement',
    deletingBtn: 'Suppression en cours...',
    errorOffline: 'Une connexion internet est requise pour supprimer votre compte et vos données.',
    errorKeywordMismatch: 'Veuillez taper {keyword} exactement pour confirmer.',
    errorPasswordRequired: 'Entrez votre mot de passe actuel pour confirmer.',
    errorWrongPassword: 'Mot de passe incorrect. Aucune donnée n’a été supprimée.',
    errorPopupCancelled: 'La vérification Google a été annulée. Aucune donnée n’a été supprimée.',
    errorRecentLogin: 'Par sécurité, déconnectez-vous, reconnectez-vous et réessayez.',
    errorGeneric: 'Impossible de supprimer le compte pour le moment. Réessayez plus tard.',
  },
  it: {
    sectionTitle: 'Zona di pericolo',
    openBtn: 'Elimina account e dati',
    modalTitle: 'Elimina definitivamente l’account',
    warningLead: 'Questa azione è permanente e irreversibile. Verranno eliminati:',
    itemsList: [
      'Il tuo profilo e le impostazioni dell’account.',
      'Tutti i mesi, entrate, spese fisse/giornaliere e barattoli nel cloud.',
      'Le tue categorie personalizzate e i dati locali di questo account.',
    ],
    confirmKeyword: 'ELIMINA',
    confirmKeywordLabel: 'Scrivi {keyword} per confermare',
    confirmKeywordPlaceholder: 'ELIMINA',
    passwordLabel: 'Password attuale',
    passwordPlaceholder: 'Inserisci la password attuale',
    googleReauthNote: 'Confermando si aprirà una finestra Google per verificare la tua identità.',
    offlineWarning: 'Serve una connessione internet e una sessione attiva per eliminare l’account.',
    cancelBtn: 'Annulla',
    confirmBtn: 'Elimina definitivamente',
    deletingBtn: 'Eliminazione in corso...',
    errorOffline: 'Serve una connessione internet per eliminare l’account e i dati nel cloud.',
    errorKeywordMismatch: 'Scrivi {keyword} esattamente per confermare.',
    errorPasswordRequired: 'Inserisci la password attuale per confermare.',
    errorWrongPassword: 'Password errata. Nessun dato è stato eliminato.',
    errorPopupCancelled: 'Verifica Google annullata. Nessun dato è stato eliminato.',
    errorRecentLogin: 'Per sicurezza, esci, accedi nuovamente e riprova.',
    errorGeneric: 'Impossibile eliminare l’account in questo momento. Riprova più tardi.',
  },
  de: {
    sectionTitle: 'Gefahrenzone',
    openBtn: 'Konto und Daten löschen',
    modalTitle: 'Konto dauerhaft löschen',
    warningLead: 'Dieser Vorgang ist endgültig und kann nicht rückgängig gemacht werden. Gelöscht werden:',
    itemsList: [
      'Dein Profil und deine Kontoeinstellungen.',
      'Alle Monate, Einnahmen, Fixkosten, täglichen Ausgaben und Gläser in der Cloud.',
      'Deine eigenen Kategorien und lokalen Daten dieses Kontos auf diesem Gerät.',
    ],
    confirmKeyword: 'LÖSCHEN',
    confirmKeywordLabel: 'Gib {keyword} zur Bestätigung ein',
    confirmKeywordPlaceholder: 'LÖSCHEN',
    passwordLabel: 'Aktuelles Passwort',
    passwordPlaceholder: 'Aktuelles Passwort eingeben',
    googleReauthNote: 'Zur Bestätigung öffnet sich ein Google-Fenster zur Identitätsprüfung.',
    offlineWarning: 'Für das Löschen sind eine aktive Internetverbindung und Sitzung erforderlich.',
    cancelBtn: 'Abbrechen',
    confirmBtn: 'Dauerhaft löschen',
    deletingBtn: 'Konto wird gelöscht...',
    errorOffline: 'Für das Löschen deines Kontos und der Cloud-Daten ist Internet erforderlich.',
    errorKeywordMismatch: 'Bitte gib {keyword} exakt zur Bestätigung ein.',
    errorPasswordRequired: 'Gib dein aktuelles Passwort ein, um fortzufahren.',
    errorWrongPassword: 'Falsches Passwort. Es wurden keine Daten gelöscht.',
    errorPopupCancelled: 'Google-Bestätigung abgebrochen. Es wurden keine Daten gelöscht.',
    errorRecentLogin: 'Bitte melde dich aus Sicherheitsgründen ab, wieder an und versuche es erneut.',
    errorGeneric: 'Das Konto konnte derzeit nicht gelöscht werden. Bitte später erneut versuchen.',
  },
};

export function getDeleteAccountCopy(language: string = 'es'): DeleteAccountCopy {
  const lang = normalizeLanguageCode(language);
  return DELETE_ACCOUNT_COPY[lang] || DELETE_ACCOUNT_COPY.es;
}

/**
 * Removes all localStorage entries and queued sync operations belonging strictly
 * to the specified userId, without touching guest or other users' data.
 */
export function clearLocalUserData(userId: string): void {
  if (!userId || typeof localStorage === 'undefined') return;
  try {
    const keysToRemove: string[] = [];
    const uidSuffix = `_${userId}`;
    const userScopedToken = `_user_${userId}`;

    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (!key) continue;
      if (
        (key.startsWith('nita_') && key.endsWith(uidSuffix)) ||
        (key.startsWith('nita_') && key.endsWith(userScopedToken))
      ) {
        keysToRemove.push(key);
      }
    }

    for (const key of keysToRemove) {
      localStorage.removeItem(key);
    }

    const queue = getPendingSyncQueue();
    const filtered = queue.filter((item) => item.userId !== userId);
    if (filtered.length !== queue.length) {
      savePendingSyncQueue(filtered);
    }
  } catch (err) {
    console.warn('Warning while clearing local user data:', err);
  }
}

export interface DeleteFirestoreDataDeps {
  listAndDeleteCollection?: (collectionPath: string) => Promise<void>;
  deleteProfileDoc?: (userId: string) => Promise<void>;
}

async function deleteSubcollectionDocs(collectionPath: string): Promise<void> {
  const colRef = collection(db, collectionPath);
  const snap = await getDocs(colRef);
  if (snap.empty) return;

  const docs = snap.docs;
  for (let i = 0; i < docs.length; i += MAX_BATCH_DELETE_SIZE) {
    const chunk = docs.slice(i, i + MAX_BATCH_DELETE_SIZE);
    const batch = writeBatch(db);
    for (const d of chunk) {
      batch.delete(d.ref);
    }
    await batch.commit();
  }
}

/**
 * Deletes all Firestore records for a user: months subcollection, categories
 * subcollection, and finally the root users/{userId} profile document.
 */
export async function deleteUserFirestoreData(
  userId: string,
  deps?: DeleteFirestoreDataDeps
): Promise<void> {
  const listAndDelete = deps?.listAndDeleteCollection ?? deleteSubcollectionDocs;
  const deleteProfile =
    deps?.deleteProfileDoc ??
    (async (uid: string) => {
      await deleteDoc(doc(db, 'users', uid));
    });

  try {
    await listAndDelete(`users/${userId}/months`);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${userId}/months`);
  }

  try {
    await listAndDelete(`users/${userId}/categories`);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${userId}/categories`);
  }

  try {
    await deleteProfile(userId);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${userId}`);
  }
}

export interface AccountDeletionDeps {
  getCurrentUser?: () => User | null;
  isOnlineFn?: () => boolean;
  reauthWithPasswordFn?: (user: User, email: string, password: string) => Promise<void>;
  reauthWithGoogleFn?: (user: User) => Promise<void>;
  deleteFirestoreDataFn?: (userId: string) => Promise<void>;
  deleteAuthUserFn?: (user: User) => Promise<void>;
  clearLocalDataFn?: (userId: string) => void;
}

function getFirebaseErrorCode(err: unknown): string {
  const code = (err as { code?: unknown })?.code;
  return typeof code === 'string' ? code.trim().toLowerCase() : '';
}

function mapDeleteAccountError(err: unknown, copy: DeleteAccountCopy): string {
  const code = getFirebaseErrorCode(err);
  if (
    code === 'auth/wrong-password' ||
    code === 'auth/invalid-credential' ||
    code === 'auth/invalid-login-credentials'
  ) {
    return copy.errorWrongPassword;
  }
  if (
    code === 'auth/popup-closed-by-user' ||
    code === 'auth/cancelled-popup-request' ||
    code === 'auth/user-cancelled'
  ) {
    return copy.errorPopupCancelled;
  }
  if (code === 'auth/requires-recent-login') {
    return copy.errorRecentLogin;
  }
  if (code === 'auth/network-request-failed') {
    return copy.errorOffline;
  }
  return copy.errorGeneric;
}

/**
 * Re-authenticates the user BEFORE removing any cloud data so failed verification
 * never leaves a half-deleted account. Order:
 * 1) Re-authenticate (password credential or Google popup)
 * 2) Delete all Firestore documents (months, categories, user profile)
 * 3) Delete Firebase Auth user record
 * 4) Clear localStorage keys scoped to this userId
 */
export async function reauthenticateAndDeleteAccount(params: {
  password?: string;
  language?: string;
  deps?: AccountDeletionDeps;
}): Promise<void> {
  const { password, language = 'es', deps } = params;
  const copy = getDeleteAccountCopy(language);

  const isOnlineNow = deps?.isOnlineFn
    ? deps.isOnlineFn()
    : typeof navigator === 'undefined' || navigator.onLine;
  if (!isOnlineNow) {
    throw new Error(copy.errorOffline);
  }

  const fbUser = deps?.getCurrentUser ? deps.getCurrentUser() : auth.currentUser;
  if (!fbUser) {
    throw new Error(copy.errorRecentLogin);
  }

  const hasPasswordProvider =
    fbUser.providerData?.some((p) => p.providerId === 'password') ||
    fbUser.providerId === 'password';
  const hasGoogleProvider =
    fbUser.providerData?.some((p) => p.providerId === 'google.com') ||
    fbUser.providerId === 'google.com';

  const reauthWithPassword =
    deps?.reauthWithPasswordFn ??
    (async (user: User, email: string, currentPassword: string) => {
      const credential = EmailAuthProvider.credential(email, currentPassword);
      await reauthenticateWithCredential(user, credential);
    });

  const reauthWithGoogle =
    deps?.reauthWithGoogleFn ??
    (async (user: User) => {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      await reauthenticateWithPopup(user, provider);
    });

  // 1. Re-authenticate strictly before deleting any data
  try {
    if (hasPasswordProvider && fbUser.email) {
      if (!password || !password.trim()) {
        throw new Error(copy.errorPasswordRequired);
      }
      await reauthWithPassword(fbUser, fbUser.email, password);
    } else if (hasGoogleProvider) {
      await reauthWithGoogle(fbUser);
    } else {
      throw new Error(copy.errorRecentLogin);
    }
  } catch (err) {
    if (err instanceof Error && err.message === copy.errorPasswordRequired) {
      throw err;
    }
    throw new Error(mapDeleteAccountError(err, copy));
  }

  const uid = fbUser.uid;
  const deleteCloudData = deps?.deleteFirestoreDataFn ?? deleteUserFirestoreData;
  const removeAuthUser = deps?.deleteAuthUserFn ?? ((user: User) => deleteUser(user));
  const wipeLocal = deps?.clearLocalDataFn ?? clearLocalUserData;

  // 2. Delete all Firestore data owned by this user
  try {
    await deleteCloudData(uid);
  } catch (err) {
    const code = getFirebaseErrorCode(err);
    if (code === 'auth/network-request-failed' || code === 'unavailable') {
      throw new Error(copy.errorOffline);
    }
    throw new Error(copy.errorGeneric);
  }

  // 3. Delete the Firebase Authentication user
  try {
    await removeAuthUser(fbUser);
  } catch (err) {
    throw new Error(mapDeleteAccountError(err, copy));
  }

  // 4. Wipe local storage keys scoped exclusively to this user
  wipeLocal(uid);
}
