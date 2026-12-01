// REQ-0001
module proof_snapshots {
  type Entry = {
    call: int,
    server: str,
    routes: Set[str],
    reason: str,
    outcome: str,
    cells: int,
    cause: str,
  }

  type Request = {
    server: str,
    routes: Set[str],
    reason: str,
    viewports: int,
    schemes: int,
  }

  pure val MAX_ROUTES = 10
  pure val MAX_CELLS = 60
  pure val MAX_CALLS = 6
  pure val VIEWPORTS = 3
  pure val SCHEMES = 2

  pure val LISTED_SERVERS = Set("web", "admin")
  pure val SERVER_NAMES = Set("web", "admin", "ghost")
  pure val CONCRETE_ROUTES = Set("/", "/a", "/b", "/c", "/d", "/e", "/f", "/g", "/h", "/i", "/j", "/k")

  var mode: str
  var ledger: List[Entry]
  var captured: int
  var visual: str

  pure def ran(entries: List[Entry]): List[Entry] =
    entries.select(e => e.outcome != "refused")

  pure def callsUsed(entries: List[Entry]): int =
    ran(entries).length()

  pure def routesUsed(entries: List[Entry]): Set[(str, str)] =
    ran(entries).foldl(Set(), (acc, e) => acc.union(e.routes.map(r => (e.server, r))))

  pure def cellsUsed(entries: List[Entry]): int =
    ran(entries).foldl(0, (acc, e) => acc + e.cells)

  pure def cellsOf(request: Request): int =
    request.routes.size() * request.viewports * request.schemes

  // REQ-0001
  pure def refusal(entries: List[Entry], request: Request, budgeted: bool): str =
    if (not(LISTED_SERVERS.contains(request.server))) "server"
    else if (request.routes.size() == 0) "no-routes"
    else if (not(request.routes.subseteq(CONCRETE_ROUTES))) "route"
    else if (request.reason == "") "reason"
    else if (request.viewports == 0 or request.schemes == 0) "selection"
    else if (not(budgeted)) "none"
    else if (callsUsed(entries) + 1 > MAX_CALLS) "maxCalls"
    else if (routesUsed(entries).union(request.routes.map(r => (request.server, r))).size() > MAX_ROUTES) "maxRoutes"
    else if (cellsUsed(entries) + cellsOf(request) > MAX_CELLS) "maxCells"
    else "none"

  pure def entryOf(entries: List[Entry], request: Request, cause: str, outcome: str): Entry = {
    call: entries.length() + 1,
    server: request.server,
    routes: request.routes,
    reason: request.reason,
    outcome: outcome,
    cells: if (outcome == "shot") cellsOf(request) else 0,
    cause: cause,
  }

  // REQ-0001
  pure def judgedVisual(given: str, entries: List[Entry]): str =
    if (given != "pass") given
    else if (entries.select(e => e.outcome == "failed").length() > 0) "not-run"
    else if (entries.select(e => e.outcome == "shot" and e.cells > 0).length() == 0) "not-run"
    else given

  pure def budgetedFor(m: str): bool = m == "agent"

  action init = all {
    nondet m = Set("agent", "trivial").oneOf()
    mode' = m,
    ledger' = List(),
    captured' = 0,
    visual' = "open",
  }

  action refuse(request: Request): bool = {
    val cause = refusal(ledger, request, budgetedFor(mode))
    all {
      visual == "open",
      cause != "none",
      ledger' = ledger.append(entryOf(ledger, request, cause, "refused")),
      captured' = captured,
      mode' = mode,
      visual' = visual,
    }
  }

  action shoot(request: Request): bool = all {
    visual == "open",
    refusal(ledger, request, budgetedFor(mode)) == "none",
    ledger' = ledger.append(entryOf(ledger, request, "none", "shot")),
    captured' = captured + cellsOf(request),
    mode' = mode,
    visual' = visual,
  }

  action captureFails(request: Request): bool = all {
    visual == "open",
    refusal(ledger, request, budgetedFor(mode)) == "none",
    ledger' = ledger.append(entryOf(ledger, request, "none", "failed")),
    captured' = captured,
    mode' = mode,
    visual' = visual,
  }

  action judge(given: str): bool = all {
    visual == "open",
    mode == "agent",
    visual' = judgedVisual(given, ledger),
    ledger' = ledger,
    captured' = captured,
    mode' = mode,
  }

  pure def requestOf(fault: int, server: str, routes: Set[str], one: str, viewports: int, schemes: int): Request = {
    server: if (fault == 1) "ghost" else server,
    routes: if (fault == 2) routes.union(Set("/posts/[id]")) else if (fault == 3) routes.union(Set("https://x.test/")) else if (fault == 4) Set() else if (fault >= 8 and fault <= 11) Set(one) else routes,
    reason: if (fault == 5) "" else "the change shows on these pages",
    viewports: if (fault == 6) 0 else viewports,
    schemes: if (fault == 7) 0 else schemes,
  }

  action step = {
    nondet fault = 0.to(13).oneOf()
    nondet server = LISTED_SERVERS.oneOf()
    nondet routes = CONCRETE_ROUTES.powerset().oneOf()
    nondet one = Set("/", "/a", "/b").oneOf()
    nondet viewports = 1.to(VIEWPORTS).oneOf()
    nondet schemes = 1.to(SCHEMES).oneOf()
    nondet given = Set("pass", "fail").oneOf()
    val request = requestOf(fault, server, routes, one, viewports, schemes)
    any {
      refuse(request),
      shoot(request),
      captureFails(request),
      all { fault == 13, judge(given) },
    }
  }

  // REQ-0001
  val callsWithinBudget = mode == "agent" implies callsUsed(ledger) <= MAX_CALLS
  val routesWithinBudget = mode == "agent" implies routesUsed(ledger).size() <= MAX_ROUTES
  val cellsWithinBudget = mode == "agent" implies cellsUsed(ledger) <= MAX_CELLS

  // REQ-0001
  val refusedMakesNoShot =
    captured == ledger.select(e => e.outcome == "shot").foldl(0, (acc, e) => acc + e.cells)
      and ledger.select(e => e.outcome == "refused").foldl(true, (ok, e) => ok and e.cells == 0 and e.cause != "none")
  val ledgerInOrder = ledger.indices().forall(i => ledger[i].call == i + 1)
  val acceptedAreValid =
    ran(ledger).foldl(true, (ok, e) => ok and e.reason != "" and LISTED_SERVERS.contains(e.server)
      and e.routes.size() > 0 and e.routes.subseteq(CONCRETE_ROUTES))

  // REQ-0001
  val visualPassNeedsShot =
    visual == "pass" implies (
      ledger.select(e => e.outcome == "shot" and e.cells > 0).length() > 0
        and ledger.select(e => e.outcome == "failed").length() == 0
    )

  // REQ-0001
  val trivialNeverRefusedForBudget =
    mode == "trivial" implies ledger.select(e => Set("maxCalls", "maxRoutes", "maxCells").contains(e.cause)).length() == 0

  val agentRefusedForBudget = mode == "agent" and ledger.select(e => e.cause == "maxCells" or e.cause == "maxRoutes" or e.cause == "maxCalls").length() > 0
  val agentPassedVisual = visual == "pass"
  val passTurnedNotRun = visual == "not-run"
  val trivialOverAgentBudget = mode == "trivial" and cellsUsed(ledger) > MAX_CELLS
  val captureFailed = ledger.select(e => e.outcome == "failed").length() > 0
}
