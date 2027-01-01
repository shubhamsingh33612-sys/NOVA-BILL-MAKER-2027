package com.novabill.app.auth

import android.content.Context
import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.credentials.exceptions.GetCredentialCancellationException
import com.google.android.libraries.identity.googleid.GetGoogleIdOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.GoogleAuthProvider
import com.novabill.app.R
import kotlinx.coroutines.tasks.await

/**
 * Performs native Google Sign-In via Android Credential Manager and exchanges
 * the verified Google ID token for a Firebase Auth session.
 */
object GoogleSignInHelper {
    suspend fun signInWithGoogle(context: Context, auth: FirebaseAuth): Result<Unit> {
        return try {
            val webClientId = context.getString(R.string.default_web_client_id).trim()
            if (webClientId.isBlank() || webClientId.startsWith("YOUR_")) {
                return Result.failure(
                    IllegalStateException("default_web_client_id is not configured in strings.xml."),
                )
            }

            val credentialManager = CredentialManager.create(context)
            val googleIdOption = GetGoogleIdOption.Builder()
                .setFilterByAuthorizedAccounts(false)
                .setServerClientId(webClientId)
                .setAutoSelectEnabled(false)
                .build()

            val request = GetCredentialRequest.Builder()
                .addCredentialOption(googleIdOption)
                .build()

            val response = credentialManager.getCredential(context, request)
            val credential = response.credential
            if (credential is CustomCredential &&
                credential.type == GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL
            ) {
                val googleCredential = GoogleIdTokenCredential.createFrom(credential.data)
                val firebaseCredential = GoogleAuthProvider.getCredential(googleCredential.idToken, null)
                auth.signInWithCredential(firebaseCredential).await()
                Result.success(Unit)
            } else {
                Result.failure(IllegalStateException("Unexpected credential type returned by Google Sign-In."))
            }
        } catch (_: GetCredentialCancellationException) {
            Result.failure(IllegalStateException("Sign-in cancelled."))
        } catch (err: Exception) {
            Result.failure(
                IllegalStateException(
                    err.message ?: "Google Sign-In failed. Confirm SHA-1/SHA-256 and google-services.json are configured.",
                ),
            )
        }
    }
}
