package com.novabill.app.auth

import android.app.Activity
import android.content.Context
import android.content.ContextWrapper
import android.util.Log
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
import com.google.firebase.FirebaseException
import com.google.firebase.FirebaseNetworkException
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
    private const val TAG = "NovaGoogleSignIn"

    suspend fun signInWithGoogle(activity: Activity, auth: FirebaseAuth): Result<Unit> {
        if (activity.isFinishing || activity.isDestroyed) {
            return Result.failure(
                IllegalStateException("Unable to start Google Sign-In because the screen is no longer active."),
            )
        }

        val webClientId = activity.getString(R.string.default_web_client_id).trim()
        GoogleSignInErrorMapper.validateWebClientId(webClientId)?.let { configError ->
            Log.e(TAG, "Invalid default_web_client_id configuration.")
            return Result.failure(IllegalStateException(configError))
        }

        return try {
            val credentialManager = CredentialManager.create(activity)
            val response = requestGoogleCredential(credentialManager, activity, webClientId)
            val credential = response.credential

            if (credential !is CustomCredential ||
                credential.type != GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL
            ) {
                Log.w(TAG, "Unexpected credential type: ${credential.type}")
                return Result.failure(
                    IllegalStateException("Unexpected credential type returned by Google Sign-In (${credential.type})."),
                )
            }

            val googleCredential = GoogleIdTokenCredential.createFrom(credential.data)
            val idToken = googleCredential.idToken
            GoogleSignInErrorMapper.validateGoogleIdToken(idToken)?.let { tokenError ->
                Log.w(TAG, "Google ID token failed structural validation.")
                return Result.failure(IllegalStateException(tokenError))
            }

            // Never log the ID token itself.
            val firebaseCredential = GoogleAuthProvider.getCredential(idToken, null)
            val authResult = auth.signInWithCredential(firebaseCredential).await()
            if (authResult.user == null && auth.currentUser == null) {
                Log.w(TAG, "Firebase signInWithCredential completed without an active user.")
                return Result.failure(
                    IllegalStateException("Firebase sign-in did not establish a user session. Please try again."),
                )
            }

            Result.success(Unit)
        } catch (err: CancellationException) {
            throw err
        } catch (err: GetCredentialCancellationException) {
            val rawMessage = err.errorMessage?.toString()?.takeIf { it.isNotBlank() } ?: err.message
            Log.w(
                TAG,
                "GetCredentialCancellationException type=${err.type} message=${rawMessage ?: "<none>"}",
            )
            Result.failure(IllegalStateException(GoogleSignInErrorMapper.mapCancellation(rawMessage)))
        } catch (err: NoCredentialException) {
            val rawMessage = err.errorMessage?.toString()?.takeIf { it.isNotBlank() } ?: err.message
            Log.w(TAG, "NoCredentialException type=${err.type} message=${rawMessage ?: "<none>"}")
            Result.failure(IllegalStateException(GoogleSignInErrorMapper.mapNoCredential()))
        } catch (err: GetCredentialUnsupportedException) {
            Log.w(TAG, "GetCredentialUnsupportedException type=${err.type}")
            Result.failure(
                IllegalStateException(
                    "Google Sign-In is not supported on this device. Update Google Play services and try again.",
                ),
            )
        } catch (err: GetCredentialProviderConfigurationException) {
            Log.w(TAG, "GetCredentialProviderConfigurationException type=${err.type}")
            Result.failure(
                IllegalStateException(
                    "Google Play services Credential Manager is unavailable. Update Google Play services and try again.",
                ),
            )
        } catch (err: GetCredentialInterruptedException) {
            Log.w(TAG, "GetCredentialInterruptedException type=${err.type}")
            Result.failure(IllegalStateException("Google Sign-In was interrupted. Please try again."))
        } catch (err: GetCredentialCustomException) {
            val rawMessage = err.errorMessage?.toString()?.takeIf { it.isNotBlank() } ?: err.message
            Log.w(TAG, "GetCredentialCustomException type=${err.type} message=${rawMessage ?: "<none>"}")
            Result.failure(
                IllegalStateException(GoogleSignInErrorMapper.mapCredentialException(err.type, rawMessage)),
            )
        } catch (err: GetCredentialException) {
            val rawMessage = err.errorMessage?.toString()?.takeIf { it.isNotBlank() } ?: err.message
            Log.w(TAG, "GetCredentialException class=${err::class.java.simpleName} type=${err.type} message=${rawMessage ?: "<none>"}")
            Result.failure(
                IllegalStateException(GoogleSignInErrorMapper.mapCredentialException(err.type, rawMessage)),
            )
        } catch (err: GoogleIdTokenParsingException) {
            Log.w(TAG, "GoogleIdTokenParsingException: ${err.message ?: "<none>"}")
            Result.failure(IllegalStateException("Received an invalid Google ID token. Please try again."))
        } catch (err: FirebaseNetworkException) {
            Log.w(TAG, "FirebaseNetworkException: ${err.message ?: "<none>"}")
            Result.failure(
                IllegalStateException(
                    "Network error while contacting Firebase Authentication. Check your connection and try again.",
                ),
            )
        } catch (err: FirebaseAuthException) {
            Log.w(TAG, "FirebaseAuthException code=${err.errorCode} message=${err.message ?: "<none>"}")
            Result.failure(
                IllegalStateException(GoogleSignInErrorMapper.mapFirebaseAuthError(err.errorCode, err.message)),
            )
        } catch (err: FirebaseException) {
            Log.w(TAG, "FirebaseException: ${err.message ?: "<none>"}")
            Result.failure(
                IllegalStateException(
                    "Firebase authentication failed: ${err.message ?: "Please try again."}",
                ),
            )
        } catch (err: Exception) {
            Log.w(TAG, "Unexpected sign-in exception=${err::class.java.simpleName} message=${err.message ?: "<none>"}")
            Result.failure(
                IllegalStateException(
                    "Google Sign-In failed (${err::class.java.simpleName}): ${err.message ?: "Please try again."}",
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
        } catch (err: NoCredentialException) {
            Log.w(TAG, "GetSignInWithGoogleOption returned NoCredentialException; retrying with GetGoogleIdOption.")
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


