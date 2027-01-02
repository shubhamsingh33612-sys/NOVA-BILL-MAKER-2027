package com.novabill.app

import com.novabill.app.auth.GoogleSignInErrorMapper
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class GoogleSignInErrorMapperTest {
    @Test
    fun validatesWebClientIdFormat() {
        assertNull(
            GoogleSignInErrorMapper.validateWebClientId(
                "1035546649055-ca2vlrpiufj2ms1j24b07tii9c9021qt.apps.googleusercontent.com",
            ),
        )
        assertNotNull(GoogleSignInErrorMapper.validateWebClientId(""))
        assertNotNull(GoogleSignInErrorMapper.validateWebClientId("YOUR_WEB_CLIENT_ID"))
        assertNotNull(GoogleSignInErrorMapper.validateWebClientId("not-a-client-id.example.com"))
    }

    @Test
    fun validatesGoogleIdTokenJwtStructure() {
        assertNull(GoogleSignInErrorMapper.validateGoogleIdToken("aaa.bbb.ccc"))
        assertNotNull(GoogleSignInErrorMapper.validateGoogleIdToken(""))
        assertNotNull(GoogleSignInErrorMapper.validateGoogleIdToken("only-one-part"))
        assertNotNull(GoogleSignInErrorMapper.validateGoogleIdToken("aaa..ccc"))
    }

    @Test
    fun cancellationDoesNotMaskReauthAndOAuthErrors() {
        val reauth = GoogleSignInErrorMapper.mapCancellation("[16] Account reauth failed.")
        assertTrue(reauth.contains("re-authentication failed", ignoreCase = true))
        assertTrue(reauth.contains("SHA-1"))

        val devError = GoogleSignInErrorMapper.mapCancellation("[28444] Developer console is not set up correctly.")
        assertTrue(devError.contains("OAuth configuration error", ignoreCase = true))
        assertTrue(devError.contains("com.novabill.app"))

        val playServicesCancel = GoogleSignInErrorMapper.mapCancellation("activity is cancelled by the user")
        assertTrue(playServicesCancel.contains("activity is cancelled by the user"))
        assertTrue(playServicesCancel.contains("SHA-1"))

        val networkCancel = GoogleSignInErrorMapper.mapCancellation("Network timeout while fetching token")
        assertTrue(networkCancel.contains("Network error", ignoreCase = true))

        val plainCancel = GoogleSignInErrorMapper.mapCancellation("User dismissed sheet")
        assertTrue(plainCancel.contains("cancelled", ignoreCase = true))
        assertTrue(plainCancel.contains("User dismissed sheet"))
    }

    @Test
    fun mapsCustomCredentialAndFirebaseAuthErrorsAccurately() {
        val oauthMismatch = GoogleSignInErrorMapper.mapCredentialException(
            "androidx.credentials.TYPE_CUSTOM",
            "[28444] Developer console is not set up correctly",
        )
        assertTrue(oauthMismatch.contains("OAuth configuration mismatch", ignoreCase = true))

        val genericCredential = GoogleSignInErrorMapper.mapCredentialException(
            "androidx.credentials.TYPE_UNKNOWN",
            "Play Services unavailable",
        )
        assertTrue(genericCredential.contains("TYPE_UNKNOWN"))
        assertTrue(genericCredential.contains("Play Services unavailable"))

        val invalidCred = GoogleSignInErrorMapper.mapFirebaseAuthError(
            "ERROR_INVALID_CREDENTIAL",
            "Invalid audience",
        )
        assertTrue(invalidCred.contains("ERROR_INVALID_CREDENTIAL"))
        assertTrue(invalidCred.contains("default_web_client_id"))

        val disabledProvider = GoogleSignInErrorMapper.mapFirebaseAuthError(
            "ERROR_OPERATION_NOT_ALLOWED",
            null,
        )
        assertTrue(disabledProvider.contains("disabled", ignoreCase = true))
    }
}
