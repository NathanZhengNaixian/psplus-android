package io.github.nathanzhengnaixian.psplus

import org.junit.Assert.assertEquals
import org.junit.Test

class ClassesTest {
    private val found = Classes.parse("Carry Optics: B\nOpen: U")

    @Test fun typedWinsInItsOwnDivisionOnly() {
        val typed = mapOf("Open" to "C", "Revolver" to "D")
        assertEquals("Carry Optics: B\nOpen: C\nRevolver: D", Classes.text(Classes.merge(found, typed)))
        val later = Classes.parse("Carry Optics: A\nOpen: B")
        assertEquals("Carry Optics: A\nOpen: C\nRevolver: D", Classes.text(Classes.merge(later, typed)))
    }

    @Test fun onlyKnownLinesFromAPage() {
        val page = "Name: A\nOpen: C\nCarry Optics: B\nLimited-10: U\nOpen: D\n1/2/27: M\nPCC: Q"
        assertEquals("Carry Optics: B\nOpen: C\nLimited 10: U", Classes.text(Classes.known(page)))
        assertEquals(emptyMap<String, String>(), Classes.known(""))
    }

    @Test fun oldTextIsConverted() {
        assertEquals(mapOf("Open" to "C"), Classes.convert("Carry Optics: B\nOpen: C", found))
        assertEquals(mapOf("Limited Optics" to "M", "PCC" to "A"), Classes.convert("lo：m\n\n PCC a ", found))
    }

    @Test fun nothingInOldTextIsLost() {
        assertEquals(mapOf("Other" to "B"), Classes.convert("B", found))
        assertEquals(mapOf("Open" to "C", "Other" to "GM soon, open: D"), Classes.convert("Open: C\nGM soon\nopen: D", found))
    }

    @Test fun sameMemberNumber() {
        assertEquals(true, Classes.sameNumber("A000001", "TY000001"))
        assertEquals(true, Classes.sameNumber("a-000001", "A000001"))
        assertEquals(true, Classes.sameNumber("", " "))
        assertEquals(false, Classes.sameNumber("A000001", "A000002"))
        assertEquals(false, Classes.sameNumber("A000001", ""))
    }
}
