package com.novabill.app.auth

/**
 * Pure Kotlin error classification and input validation helpers for Android
 * Credential Manager + Firebase Google Sign-In.
 *
 * Kept free of Android framework dependencies so every failure mapping can be
 * exercised directly by JVM unit tests (`:app:testDebugUnitTest`).
 */
object GoogleSignInErrorMapper {
    private const val EXPECTED_PACKAGE = "com.novabill.app"
    private const val EXPECTED_PROJECT_ID = "nomadic-caldron-6tpdm"
    private val WEB_CLIENT_ID_REGEX = Regex("^\\d+-[a-z0-9-]+\\.apps\\.googleusercontent\\.com$")

    /**
     * Validates that `default_web_client_id` is a properly formatted Google OAuth
     * Web Client ID (and not blank or a placeholder). Returns `null` when valid,
     * or a user-facing error message when invalid.
     */
    fun validateWebClientId(rawClientId: String): String? {
        val trimmed = rawClientId.trim()
        if (trimmed.isBlank() || trimmed.startsWith("YOUR_") || !WEB_CLIENT_ID_REGEX.matches(trimmed)) {
            return "Invalid default_web_client_id. Configure the Web OAuth client ID (client_type: 3) " +
                "from Firebase project $EXPECTED_PROJECT_ID."
        }
        return null
    }

    /**
     * Performs a lightweight structural check on the Google ID token before handing
     * it to Firebase Auth. Never logs or echoes the token value.
     */
    fun validateGoogleIdToken(rawToken: String): String? {
        val trimmed = rawToken.trim()
        if (trimmed.isBlank()) {
            return "Google Sign-In returned an empty ID token. Please try again."
        }
        val parts = trimmed.split('.')
        if (parts.size != 3 || parts.any { it.isBlank() }) {
            return "Google Sign-In returned a malformed ID token. Please try again."
        }
        return null
    }

    /**
     * Maps a [androidx.credentials.exceptions.GetCredentialCancellationException]
     * without assuming every cancellation was triggered by the user.
     *
     * On Android Credential Manager, Google Play Services frequently wraps OAuth,
     * SHA-1 mismatch, `[16] Account reauth failed`, and consent-screen failures
     * inside `GetCredentialCancellationException` right after account selection.
     */
    fun mapCancellation(rawMessage: String?): String {
        val detail = cleanDetail(rawMessage)
        val lower = detail?.lowercase().orEmpty()

        return when {
            lower.contains("28444") ||
                lower.contains("developer console") ||
                lower.contains("developer_error") ||
                lower.contains("unregistered") ||
                lower.contains("sha-1") ||
                lower.contains("sha1") ||
                lower.contains("oauth") ||
                lower.contains("client id") ->
                "Google Sign-In OAuth configuration error (${detail}). " +
                    "Verify the APK signing SHA-1 fingerprint, package $EXPECTED_PACKAGE, " +
                    "and Web OAuth client ID in Firebase project $EXPECTED_PROJECT_ID."

            lower.contains("reauth") || containsStatusCode16(lower) ->
                "Google account re-authentication failed (${detail}). " +
                    "This usually happens when the APK signing SHA-1 is not registered for " +
                    "$EXPECTED_PACKAGE in Firebase project $EXPECTED_PROJECT_ID, or the account " +
                    "is blocked by OAuth consent screen Testing restrictions."

            lower.contains("network") || lower.contains("timeout") || lower.contains("offline") ->
                "Network error during Google Sign-In (${detail}). Check your internet connection and try again."

            lower.contains("activity is cancelled by the user") ->
                "Google Sign-In stopped right after account selection (\"$detail\"). " +
                    "If you did not dismiss the dialog, verify that this APK's signing SHA-1 " +
                    "is registered for $EXPECTED_PACKAGE in Firebase project $EXPECTED_PROJECT_ID, " +
                    "google-services.json includes the matching Android & Web OAuth clients, " +
                    "and your Google account is allowed on the OAuth consent screen."

            detail != null ->
                "Sign-in was cancelled ($detail)."

            else ->
                "Sign-in was cancelled before Google returned a credential."
        }
    }

    /**
     * Maps a `GetCredentialCustomException` or base `GetCredentialException`.
     */
    fun mapCredentialException(type: String, rawMessage: String?): String {
        val detail = cleanDetail(rawMessage) ?: type.ifBlank { "unknown error" }
        val lower = "$type $detail".lowercase()

        return when {
            lower.contains("28444") ||
                lower.contains("developer console") ||
                lower.contains("developer_error") ||
                lower.contains("unregistered") ->
                "Google Sign-In OAuth configuration mismatch ($detail). " +
                    "Verify the APK SHA-1/SHA-256 fingerprint and Web client ID for " +
                    "$EXPECTED_PACKAGE in Firebase project $EXPECTED_PROJECT_ID."

            lower.contains("reauth") || containsStatusCode16(lower) ->
                "Google account authorization failed ($detail). " +
                    "Verify SHA-1 registration for $EXPECTED_PACKAGE and OAuth consent screen settings."

            lower.contains("network") || lower.contains("timeout") ->
                "Network error during Google Sign-In ($detail). Check your connection and try again."

            else ->
                "Google Sign-In failed ($type): $detail"
        }
    }

    fun mapNoCredential(): String =
        "No Google account is available for sign-in on this device. " +
            "Add a Google account in Settings and update Google Play services. " +
            "If an account is already signed in, verify SHA-1/SHA-256 and Google Sign-In " +
            "are enabled for $EXPECTED_PACKAGE in Firebase project $EXPECTED_PROJECT_ID."

    fun mapFirebaseAuthError(errorCode: String, rawMessage: String?): String {
        val code = errorCode.ifBlank { "UNKNOWN" }
        val detail = cleanDetail(rawMessage)
        return when (code) {
            "ERROR_INVALID_CREDENTIAL", "ERROR_INVALID_CUSTOM_TOKEN" ->
                "Firebase rejected the Google ID token ($code). " +
                    "Verify default_web_client_id matches the Web OAuth client in Firebase project " +
                    "$EXPECTED_PROJECT_ID${detail?.let { ": $it" }.orEmpty()}."

            "ERROR_OPERATION_NOT_ALLOWED" ->
                "Google Sign-In provider is disabled in Firebase Authentication for $EXPECTED_PROJECT_ID."

            "ERROR_USER_DISABLED" ->
                "This Google account has been disabled in Firebase Authentication."

            "ERROR_NETWORK_REQUEST_FAILED" ->
                "Network error while contacting Firebase Authentication. Check your connection and try again."

            else ->
                "Firebase sign-in failed ($code): ${detail ?: "Verify Google Sign-In is enabled in Firebase."}"
        }
    }

    private fun cleanDetail(raw: String?): String? =
        raw?.replace(Regex("\\s+"), " ")?.trim()?.takeIf { it.isNotBlank() }

    private fun containsStatusCode16(lower: String): Boolean =
        lower.contains("[16]") || lower.contains("status code 16") || lower.contains("code: 16")
}
