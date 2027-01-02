package com.novabill.app.auth

import android.app.Activity
import android.content.Context
import android.content.ContextWrapper
import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.credentials.GetCredentialResponse
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.GetCredentialCustomException
import androidx.credentials.exceptions.GetCredentialException
import androidx.credentials.exceptions.GetCredentialInterruptedException
import androidx.credentials.exceptions.GetCredentialProviderConfigurationException
import androidx.credentials.exceptions.GetCredentialUnsupportedException
import androidx.credentials.exceptions.NoCredentialException
import com.google.android.libraries.identity.googleid.GetGoogleIdOption
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import com.google.android.libraries.identity.googleid.GoogleIdTokenParsingException
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.FirebaseAuthException
import com.google.firebase.auth.GoogleAuthProvider
import com.novabill.app.R
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.tasks.await

/**
 * Unwraps nested [ContextWrapper] instances to find the host [Activity] required
 * by Android Credential Manager to present the interactive Google Sign-In sheet.
 */
fun Context.findActivity(): Activity? {
    var current: Context? = this
    while (current is ContextWrapper) {
        if (current is Activity) return current
        current = current.baseContext
    }
    return null
}

/**
 * Performs native Google Sign-In via Android Credential Manager and exchanges
 * the verified Google ID token for a Firebase Auth session.
 */
object GoogleSignInHelper {
    suspend fun signInWithGoogle(activity: Activity, auth: FirebaseAuth): Result<Unit> {
        if (activity.isFinishing || activity.isDestroyed) {
            return Result.failure(
                IllegalStateException("Unable to start Google Sign-In because the screen is no longer active."),
            )
        }

        val webClientId = activity.getString(R.string.default_web_client_id).trim()
        if (webClientId.isBlank() ||
            webClientId.startsWith("YOUR_") ||
            !webClientId.endsWith(".apps.googleusercontent.com")
        ) {
            return Result.failure(
                IllegalStateException(
                    "Invalid default_web_client_id. Configure the Web OAuth client ID from Firebase project nomadic-caldron-6tpdm.",
                ),
            )
        }

        return try {
            val credentialManager = CredentialManager.create(activity)
            val response = requestGoogleCredential(credentialManager, activity, webClientId)
            val credential = response.credential

            if (credential !is CustomCredential ||
                credential.type != GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL
            ) {
                return Result.failure(
                    IllegalStateException("Unexpected credential type returned by Google Sign-In."),
                )
            }

            val googleCredential = GoogleIdTokenCredential.createFrom(credential.data)
            if (googleCredential.idToken.isBlank()) {
                return Result.failure(
                    IllegalStateException("Google Sign-In returned an empty ID token. Please try again."),
                )
            }

            val firebaseCredential = GoogleAuthProvider.getCredential(googleCredential.idToken, null)
            auth.signInWithCredential(firebaseCredential).await()
            Result.success(Unit)
        } catch (err: CancellationException) {
            throw err
        } catch (_: GetCredentialCancellationException) {
            Result.failure(IllegalStateException("Sign-in cancelled."))
        } catch (_: NoCredentialException) {
            Result.failure(
                IllegalStateException(
                    "No Google account is available for sign-in on this device. " +
                        "Add a Google account in Settings and update Google Play services. " +
                        "If an account is already signed in, verify SHA-1/SHA-256 and Google Sign-In " +
                        "are enabled for com.novabill.app in Firebase project nomadic-caldron-6tpdm.",
                ),
            )
        } catch (_: GetCredentialUnsupportedException) {
            Result.failure(
                IllegalStateException(
                    "Google Sign-In is not supported on this device. Update Google Play services and try again.",
                ),
            )
        } catch (_: GetCredentialProviderConfigurationException) {
            Result.failure(
                IllegalStateException(
                    "Google Play services Credential Manager is unavailable. Update Google Play services and try again.",
                ),
            )
        } catch (_: GetCredentialInterruptedException) {
            Result.failure(IllegalStateException("Google Sign-In was interrupted. Please try again."))
        } catch (err: GetCredentialCustomException) {
            val detail = err.errorMessage?.toString()?.takeIf { it.isNotBlank() } ?: err.message ?: err.type
            Result.failure(
                IllegalStateException(
                    if (detail.contains("28444") || detail.contains("Developer console", ignoreCase = true)) {
                        "Google Sign-In OAuth configuration mismatch ($detail). Verify the APK SHA-1/SHA-256 " +
                            "fingerprint and Web client ID for com.novabill.app in Firebase."
                    } else {
                        "Google Sign-In failed: $detail"
                    },
                ),
            )
        } catch (err: GetCredentialException) {
            val detail = err.errorMessage?.toString()?.takeIf { it.isNotBlank() } ?: err.message ?: err.type
            Result.failure(IllegalStateException("Google Sign-In failed: $detail"))
        } catch (_: GoogleIdTokenParsingException) {
            Result.failure(IllegalStateException("Received an invalid Google ID token. Please try again."))
        } catch (err: FirebaseAuthException) {
            Result.failure(
                IllegalStateException(
                    "Firebase sign-in failed (${err.errorCode}): ${err.message ?: "Verify Google Sign-In is enabled in Firebase."}",
                ),
            )
        } catch (err: Exception) {
            Result.failure(
                IllegalStateException(
                    err.message ?: "Google Sign-In failed. Please try again.",
                ),
            )
        }
    }

    /**
     * Explicit "Continue with Google" taps must start with [GetSignInWithGoogleOption]
     * so account selection/authorization works even when no pre-authorized account exists
     * or One Tap is in cooldown. If that reports [NoCredentialException], retry once with
     * [GetGoogleIdOption] allowing all accounts.
     */
    private suspend fun requestGoogleCredential(
        credentialManager: CredentialManager,
        activity: Activity,
        webClientId: String,
    ): GetCredentialResponse {
        val signInWithGoogleOption = GetSignInWithGoogleOption.Builder(webClientId).build()
        val explicitRequest = GetCredentialRequest.Builder()
            .addCredentialOption(signInWithGoogleOption)
            .build()

        return try {
            credentialManager.getCredential(
                context = activity,
                request = explicitRequest,
            )
        } catch (_: NoCredentialException) {
            val googleIdOption = GetGoogleIdOption.Builder()
                .setFilterByAuthorizedAccounts(false)
                .setServerClientId(webClientId)
                .setAutoSelectEnabled(false)
                .build()
            val fallbackRequest = GetCredentialRequest.Builder()
                .addCredentialOption(googleIdOption)
                .build()
            credentialManager.getCredential(
                context = activity,
                request = fallbackRequest,
            )
        }
    }
}

