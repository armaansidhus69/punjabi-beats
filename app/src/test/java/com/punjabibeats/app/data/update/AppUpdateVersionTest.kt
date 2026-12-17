package com.punjabibeats.app.data.update

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class AppUpdateVersionTest {

    @Test
    fun normalizeVersionTag_stripsLeadingV() {
        assertEquals("1.4.3", normalizeVersionTag("v1.4.3"))
        assertEquals("1.4.3", normalizeVersionTag(" V1.4.3 "))
        assertEquals("1.4.3", normalizeVersionTag("1.4.3"))
    }

    @Test
    fun isNewerVersion_detectsHigherVersions() {
        assertTrue(isNewerVersion("v1.4.3", "1.4.2"))
        assertTrue(isNewerVersion("v1.5.0", "1.4.2"))
        assertTrue(isNewerVersion("2.0.0", "1.4.2"))
        assertTrue(isNewerVersion("1.4.2.1", "1.4.2"))
    }

    @Test
    fun isNewerVersion_ignoresEqualOrOlderVersions() {
        assertFalse(isNewerVersion("v1.4.2", "1.4.2"))
        assertFalse(isNewerVersion("1.4.2-debug", "1.4.2"))
        assertFalse(isNewerVersion("v1.4.1", "1.4.2"))
        assertFalse(isNewerVersion("v1.3.9", "1.4.2"))
        assertFalse(isNewerVersion("", "1.4.2"))
    }
}
