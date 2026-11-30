module proof_snapshots_test {
  import proof_snapshots.* from "./proof_snapshots"

  pure val home = { server: "web", routes: Set("/"), reason: "the change shows on these pages", viewports: 3, schemes: 2 }

  action agent = all { mode' = "agent", ledger' = List(), captured' = 0, visual' = "open" }
  action trivial = all { mode' = "trivial", ledger' = List(), captured' = 0, visual' = "open" }

  run chosenRoutesAreShotTest =
    agent
      .then(shoot({ ...home, routes: Set("/", "/a") }))
      .expect(ledger.length() == 1 and ledger[0].outcome == "shot" and ledger[0].routes == Set("/", "/a") and captured == 12)

  run unlistedServerIsRefusedTest =
    agent
      .then(refuse({ ...home, server: "ghost" }))
      .expect(ledger[0].cause == "server" and captured == 0)
      .then(shoot({ ...home, server: "ghost" }))
      .fail()

  run routeThatIsNotAPathIsRefusedTest =
    agent
      .then(refuse({ ...home, routes: Set("/posts/[id]") }))
      .expect(ledger[0].cause == "route")
      .then(refuse({ ...home, routes: Set("https://x.test/") }))
      .expect(ledger[1].cause == "route" and ledger[1].call == 2)

  run missingReasonIsRefusedTest =
    agent
      .then(refuse({ ...home, reason: "" }))
      .expect(ledger[0].cause == "reason" and captured == 0)

  run sixthCallIsTheLastTest =
    agent
      .then(6.reps(_ => shoot({ ...home, viewports: 1, schemes: 1 })))
      .then(refuse({ ...home, viewports: 1, schemes: 1 }))
      .expect(ledger[6].cause == "maxCalls" and callsUsed(ledger) == 6)

  run cellsOverBudgetAreRefusedTest =
    agent
      .then(shoot({ ...home, routes: Set("/", "/a", "/b", "/c", "/d", "/e", "/f", "/g", "/h", "/i") }))
      .then(refuse({ ...home, routes: Set("/"), viewports: 1, schemes: 1 }))
      .expect(ledger[1].cause == "maxCells" and cellsUsed(ledger) == 60)

  run routesOverBudgetAreRefusedTest =
    agent
      .then(shoot({ ...home, routes: Set("/", "/a", "/b", "/c", "/d", "/e", "/f", "/g", "/h", "/i"), viewports: 1, schemes: 1 }))
      .then(refuse({ ...home, routes: Set("/j"), viewports: 1, schemes: 1 }))
      .expect(ledger[1].cause == "maxRoutes")

  run failedShotMakesVisualNotRunTest =
    agent
      .then(shoot(home))
      .then(captureFails(home))
      .then(judge("pass"))
      .expect(visual == "not-run")

  run visualPassWithNoShotIsNotRunTest =
    agent
      .then(refuse({ ...home, reason: "" }))
      .then(judge("pass"))
      .expect(visual == "not-run")

  run visualPassAfterAShotStandsTest =
    agent
      .then(shoot(home))
      .then(judge("pass"))
      .expect(visual == "pass")

  run trivialTierIsNotBoundByTheBudgetTest =
    trivial
      .then(shoot({ ...home, routes: Set("/", "/a", "/b", "/c", "/d", "/e", "/f", "/g", "/h", "/i", "/j", "/k") }))
      .expect(cellsUsed(ledger) == 72 and routesUsed(ledger).size() == 12)
}
