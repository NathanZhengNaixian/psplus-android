package io.github.nathanzhengnaixian.psplus

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDate
import java.time.LocalDateTime

class ResultsTest {
    private val day = LocalDate.of(2027, 1, 2)
    private fun Results.after(page: Page, today: LocalDate) = after(page, today.atTime(23, 0))
    private fun id(n: Int) = "00000000-0000-4000-8000-%012d".format(n)
    private fun match(n: Int, name: String, date: LocalDate) = Match(id(n), name, date)
    private val old = match(1, "Demo Monthly December", day.minusDays(21))
    private val event = Event("Demo Monthly January", day)
    private fun page(recent: List<Match>, vararg upcoming: Event, account: String = "Ann Example") = Page.Dashboard(account, recent, upcoming.toList())
    private val before = Results().after(page(listOf(old), event), day.minusDays(1)).first

    @Test fun theFirstReadingIsNoNews() {
        val (state, news) = Results().after(page(listOf(old, match(2, "Yesterday", day.minusDays(1)))), day)
        assertEquals(emptyList<Match>(), news)
        assertEquals(emptySet<String>(), state.unopened)
        assertEquals(2, state.matches.size)
    }

    @Test fun waitsAndThenTellsOnce() {
        assertEquals(emptyList<Event>(), before.waiting(day.minusDays(1)))
        val shot = before.after(page(listOf(old)), day).first // the event has left Upcoming Events
        assertEquals(listOf(event), shot.waiting(day))
        val posted = match(2, "DEMO monthly January", day)
        val (state, news) = shot.after(page(listOf(posted, old)), day.plusDays(1))
        assertEquals(listOf(posted), news)
        assertEquals(setOf(posted.id), state.unopened)
        assertEquals(emptyList<Event>(), state.waiting(day.plusDays(1)))
        assertEquals(emptyList<Match>(), state.after(page(listOf(posted, old)), day.plusDays(1)).second)
        assertEquals(emptySet<String>(), state.opened(posted.id).unopened)
    }

    @Test fun resultsCanBePostedWhileTheEventIsStillListed() {
        val (state, news) = before.after(page(listOf(match(2, event.name, day), old), event), day)
        assertEquals(1, news.size)
        assertEquals(emptyList<Event>(), state.waiting(day))
        assertEquals("and stays posted", emptyList<Event>(), state.after(page(listOf(match(2, event.name, day), old), event), day).first.waiting(day))
    }

    @Test fun anotherNameOnTheSameDay() {
        val other = Event("Sample Steel Night", day)
        val both = before.after(page(listOf(old), event, other), day).first
        val state = both.after(page(listOf(match(2, "Sample Club - Steel", day), old)), day).first
        assertEquals("the words decide", listOf(event), state.waiting(day))
        val unclear = both.after(page(listOf(match(2, "XYZ 2027", day), old)), day).first
        assertEquals("two possible: keep both", 2, unclear.waiting(day).size)
        val last = state.after(page(listOf(match(3, "XYZ 2027", day), match(2, "Sample Club - Steel", day), old)), day).first
        assertEquals("only one left: that is it", 0, last.waiting(day).size)
        assertEquals("results known before do not count for another event", listOf(event), state.after(page(listOf(match(2, "Sample Club - Steel", day), old)), day).first.waiting(day))
    }

    @Test fun severalEntriesInOneMatchAreOneMatch() {
        val state = Results().after(page(listOf(old), event, event, event), day.minusDays(1)).first
        val shot = state.after(page(listOf(old), event, event, event), day).first
        assertEquals(listOf(event), shot.waiting(day))
        val posted = match(2, event.name, day)
        val (after, news) = shot.after(page(listOf(posted, posted, posted, old), event, event, event), day)
        assertEquals("one notification", listOf(posted), news)
        assertEquals("one row in My matches", listOf(posted, old), after.matches)
        assertEquals(emptyList<Event>(), after.waiting(day))
        assertEquals(emptyList<Match>(), after.after(page(listOf(posted, posted, posted, old), event, event, event), day).second)
    }

    @Test fun waitsUntilYourLastSquadIsDone() {
        val squad = mapOf(event to day.plusDays(1).atTime(14, 30))
        val posted = match(2, event.name, day)
        val early = page(listOf(posted, old), event).copy(lastSquads = squad)
        val (saturday, none) = before.after(early, day)
        assertEquals("Saturday evening, you shoot on Sunday", emptyList<Match>(), none)
        assertEquals("still waiting", listOf(event), saturday.waiting(day))
        assertEquals(emptySet<String>(), saturday.unopened)
        val sunday = early.copy(upcoming = emptyList()) // the event has left Upcoming Events
        val kept = Results.parse(saturday.toJson().toString()).after(sunday, day.plusDays(1).atTime(17, 29))
        assertEquals("not while you shoot", emptyList<Match>(), kept.second)
        val (done, news) = kept.first.after(sunday, day.plusDays(1).atTime(17, 30))
        assertEquals("then once", listOf(posted), news)
        assertEquals(emptyList<Event>(), done.waiting(day.plusDays(1)))
        assertEquals(emptyList<Match>(), done.after(sunday, day.plusDays(1).atTime(18, 0)).second)
    }

    @Test fun waitingForYourSquadHoldsOnlyThatMatch() {
        val squad = mapOf(event to day.plusDays(1).atTime(14, 30))
        val other = match(3, "Sample Steel Night", day)
        val news = before.after(page(listOf(other, match(2, "Demo January 2027", day), old), event).copy(lastSquads = squad), day).second
        assertEquals("also when the results have another name", listOf(other), news)
        val first = Results().after(page(listOf(match(2, event.name, day)), event).copy(lastSquads = squad), day).first
        assertEquals("already there at the first reading", 1, first.after(page(listOf(match(2, event.name, day))).copy(lastSquads = squad), day.plusDays(1)).second.size)
        val told = before.after(page(listOf(match(2, event.name, day), old), event), day).first
        assertEquals("never twice", 0, told.after(page(listOf(match(2, event.name, day), old), event).copy(lastSquads = squad), day.plusDays(1)).second.size)
    }

    @Test fun postedStaysPosted() {
        val renamed = match(2, "XYZ 2027", day)
        val state = before.after(page(listOf(renamed, old), event), day).first
        assertEquals(0, state.waiting(day).size)
        assertEquals(0, state.after(page(listOf(renamed, old), event), day).first.waiting(day).size)
        assertEquals(state, Results.parse(state.toJson().toString()))
    }

    @Test fun lastWeeksMatchWithTheSameNameDoesNotCount() {
        val weekly = Event("Demo Weekly", day)
        val state = Results().after(page(listOf(match(1, "Demo Weekly", day.minusDays(7))), weekly), day).first
        assertEquals(listOf(weekly), state.waiting(day))
    }

    @Test fun lastMonthsMatchWithTheSameNameDoesNotCount() {
        val monthly = Event("Demo Monthly", day)
        val state = Results().after(page(listOf(match(1, "Demo Monthly", day.minusDays(28))), monthly), day).first
        assertEquals(listOf(monthly), state.waiting(day))
    }

    @Test fun cancelledOldAndOtherAccounts() {
        assertEquals("cancelled before its day", 0, before.after(page(listOf(old)), day.minusDays(1)).first.events.size)
        val shot = before.after(page(listOf(old)), day).first
        assertEquals("never posted", 0, shot.after(page(listOf(old)), day.plusDays(15)).first.waiting(day.plusDays(15)).size)
        assertEquals("an old match added late", 0, before.after(page(listOf(old, match(9, "Old", day.minusDays(100)))), day).second.size)
        val (bob, news) = shot.after(page(listOf(match(5, "Match of Bob", day)), account = "Bob Example"), day)
        assertEquals(0, news.size + bob.waiting(day).size)
    }

    @Test fun signedOutOrUnreadableKeepsWhatIsKnown() {
        val out = before.after(Page.SignedOut, day).first
        assertTrue(out.signedOut)
        assertEquals(before.matches, out.matches)
        assertEquals(before, before.after(Page.Unknown, day).first)
        assertEquals(1, out.after(page(listOf(match(2, event.name, day), old)), day).second.size)
    }

    private fun minutes(state: Results, at: LocalDateTime) = state.nextLook(at).toMinutes()

    @Test fun looksOftenOnlyAfterAMatch() {
        val noon = day.atTime(12, 0)
        val shot = before.after(page(listOf(old)), day).first
        assertEquals(30, minutes(shot, noon))
        assertEquals("not before 10 on the day", 120, minutes(shot, day.atTime(8, 0)))
        assertEquals("nights are quiet", 7 * 60 + 15, minutes(shot, day.atTime(23, 45)))
        assertEquals("still on the third day", 30, minutes(shot, noon.plusDays(3)))
        assertEquals("then once a day", 24 * 60, minutes(shot, noon.plusDays(4)))
        assertEquals("the day before: on the day at 10", 22 * 60, minutes(before, noon.minusDays(1)))
        assertEquals("nothing planned", 24 * 60, minutes(Results(), noon))
        assertEquals(6 * 60, minutes(shot.copy(signedOut = true), noon))
    }

    @Test fun keptAsText() {
        val state = before.after(page(listOf(old, match(2, "Quote \" and \u00e9", day)), event), day).first
        assertEquals(state, Results.parse(state.toJson().toString()))
        assertEquals(Results(), Results.parse(Results().toJson().toString()))
        assertEquals(Results(), Results.parse(null))
        assertEquals(Results(), Results.parse("no json"))
    }

    @Test fun readsWhatDashboardJsReturns() {
        val json = """{"page":"dashboard","account":"Ann Example","recent":[{"id":"${id(1)}","name":"A","date":"2027-01-02"},
            {"id":"../evil","name":"B","date":"2027-01-02"},{"id":"${id(2)}","name":"C","date":"soon"}],"upcoming":[{"name":"D","date":"2027-01-09"}],
            "lastSquads":[{"name":"D","date":"2027-01-09","last":"2027-01-10T14:30"},{"name":"E","date":"2027-01-09","last":"soon"}]}"""
        assertEquals(Page.Dashboard("Ann Example", listOf(match(1, "A", day)), listOf(Event("D", day.plusDays(7))), mapOf(Event("D", day.plusDays(7)) to day.plusDays(8).atTime(14, 30))), Results.page(json))
        assertEquals(Page.SignedOut, Results.page("""{"page":"login"}"""))
        assertEquals(Page.Unknown, Results.page("null"))
        assertEquals(Page.Unknown, Results.page(null))
    }
}
