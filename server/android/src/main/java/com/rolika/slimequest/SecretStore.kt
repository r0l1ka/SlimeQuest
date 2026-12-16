package com.rolika.slimequest

import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import io.eiren.util.logging.LogManager
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * Small secrets (the hotspot password) kept encrypted in the app's preferences. The AES key is made by
 * and stays in the Android Keystore, so a copy of the preferences file alone does not reveal them.
 */
object SecretStore {
	private const val KEY_ALIAS = "slimequest-secrets"
	private const val TRANSFORMATION = "AES/GCM/NoPadding"
	private const val IV_BYTES = 12
	private const val TAG_BITS = 128

	@Synchronized
	private fun key(): SecretKey {
		val keyStore = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
		(keyStore.getKey(KEY_ALIAS, null) as? SecretKey)?.let { return it }
		val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
		generator.init(
			KeyGenParameterSpec.Builder(KEY_ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
				.setBlockModes(KeyProperties.BLOCK_MODE_GCM)
				.setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
				.setKeySize(256)
				.build(),
		)
		return generator.generateKey()
	}

	/** Base64 of the IV followed by the encrypted text. */
	fun encrypt(plain: String): String {
		val cipher = Cipher.getInstance(TRANSFORMATION)
		cipher.init(Cipher.ENCRYPT_MODE, key())
		val data = cipher.iv + cipher.doFinal(plain.toByteArray(Charsets.UTF_8))
		return Base64.encodeToString(data, Base64.NO_WRAP)
	}

	/** Null when it can't be read (for example after the Keystore key was lost). */
	fun decrypt(stored: String): String? = try {
		val data = Base64.decode(stored, Base64.NO_WRAP)
		val cipher = Cipher.getInstance(TRANSFORMATION)
		cipher.init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(TAG_BITS, data, 0, IV_BYTES))
		String(cipher.doFinal(data, IV_BYTES, data.size - IV_BYTES), Charsets.UTF_8)
	} catch (e: Exception) {
		LogManager.warning("[SlimeQuest] A saved secret could not be decrypted: ${e.javaClass.simpleName}")
		null
	}
}
