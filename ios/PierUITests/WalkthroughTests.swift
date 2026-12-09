import XCTest

/// Walks through the app the way a person would, saving a screenshot at each step.
/// Needs the demo stack running (./scripts/demo.sh).
///
/// Screenshots go to SHOT_DIR (pass TEST_RUNNER_SHOT_DIR=/some/path to xcodebuild).
final class WalkthroughTests: XCTestCase {
    private let app = XCUIApplication()
    private var counter = 0

    private var shotDir: String {
        ProcessInfo.processInfo.environment["SHOT_DIR"] ?? NSTemporaryDirectory()
    }

    override func setUp() {
        continueAfterFailure = true
        app.launchArguments += ["-accountId", "investorA"]
        app.launch()
    }

    // MARK: Helpers

    private func shot(_ name: String) {
        counter += 1
        let file = String(format: "%02d-%@.png", counter, name)
        let png = XCUIScreen.main.screenshot().pngRepresentation
        try? png.write(to: URL(fileURLWithPath: shotDir).appendingPathComponent(file))
    }

    private func pause(_ seconds: Double) {
        Thread.sleep(forTimeInterval: seconds)
    }

    private func text(containing fragment: String) -> XCUIElement {
        app.staticTexts.containing(NSPredicate(format: "label CONTAINS %@", fragment)).firstMatch
    }

    private func button(endingWith suffix: String) -> XCUIElement {
        app.buttons.matching(NSPredicate(format: "label ENDSWITH %@", suffix)).firstMatch
    }

    @discardableResult
    private func tap(_ element: XCUIElement, _ what: String, timeout: TimeInterval = 15) -> Bool {
        guard element.waitForExistence(timeout: timeout) else {
            XCTFail("찾지 못함: \(what)")
            return false
        }
        element.tap()
        return true
    }

    /// Waits for the result banner and captures it while it is on screen.
    private func expectBanner(_ fragment: String, shotName: String, timeout: TimeInterval = 40) {
        let banner = text(containing: fragment)
        XCTAssertTrue(banner.waitForExistence(timeout: timeout), "알림이 뜨지 않음: \(fragment)")
        pause(0.5)
        shot(shotName)
        pause(3.5)
    }

    private func openTab(_ name: String) {
        tap(app.tabBars.buttons[name], "탭 \(name)")
        pause(1.2)
    }

    // MARK: Walkthrough

    private func goBack() {
        tap(app.navigationBars.buttons.firstMatch, "뒤로")
        pause(1.2)
    }

    /// Scrolls the current screen until the element can be tapped.
    @discardableResult
    private func reveal(_ element: XCUIElement, _ what: String, timeout: TimeInterval = 15) -> Bool {
        guard element.waitForExistence(timeout: timeout) else {
            XCTFail("찾지 못함: \(what)")
            return false
        }
        let window = app.windows.firstMatch.frame
        var tries = 0
        while !element.isHittable && tries < 14 {
            if element.frame.midY < window.midY { app.swipeDown() } else { app.swipeUp() }
            pause(0.4)
            tries += 1
        }
        return element.isHittable
    }

    private func tapRevealed(_ element: XCUIElement, _ what: String, timeout: TimeInterval = 15) {
        if reveal(element, what, timeout: timeout) { element.tap() }
    }

    /// Opens a product from a list on the current screen: an offer card or a product row.
    private func openAsset(_ id: Int) {
        let candidates = [app.buttons["offer-card-\(id)"], app.buttons["asset-row-\(id)"], app.buttons["product-row-\(id)"]]
        let deadline = Date().addingTimeInterval(20)
        var target = candidates[0]
        search: while Date() < deadline {
            for candidate in candidates where candidate.exists {
                target = candidate
                break search
            }
            pause(0.5)
        }
        tapRevealed(target, "상품 \(id)")
        XCTAssertTrue(app.buttons["order-open"].waitForExistence(timeout: 15), "상품 화면이 뜨지 않음")
        pause(1)
    }

    private func switchAccount(_ id: String) {
        openTab("전체")
        // Back to the root of the tab if a screen is open on it.
        var tries = 0
        while !app.buttons["account-\(id)"].exists && tries < 3 {
            app.navigationBars.buttons.firstMatch.tap()
            pause(1)
            tries += 1
        }
        tapRevealed(app.buttons["account-\(id)"], "계좌 \(id)")
        pause(2.5)
    }

    private func openConsole() {
        openTab("전체")
        if !app.buttons["open-console"].exists {
            app.navigationBars.buttons.firstMatch.tap()
            pause(1)
        }
        tapRevealed(app.buttons["open-console"], "데모 콘솔")
        pause(1.5)
    }

    /// Enters a quantity, confirms and waits for the result screen. Returns whether it was accepted.
    @discardableResult
    private func subscribe(_ digits: [String], shotPrefix: String?, expect: String, allowRefusal: Bool = false) -> Bool {
        tap(app.buttons["order-open"], "청약하기")
        XCTAssertTrue(app.buttons["order-next"].waitForExistence(timeout: 10))
        for digit in digits { tap(app.buttons["key-\(digit)"], digit) }
        pause(0.6)
        if let shotPrefix { shot("\(shotPrefix)-quantity") }
        tap(app.buttons["order-next"], "다음")
        XCTAssertTrue(app.buttons["order-confirm"].waitForExistence(timeout: 10))
        pause(0.6)
        if let shotPrefix { shot("\(shotPrefix)-confirm") }
        tap(app.buttons["order-confirm"], "청약 확인")
        pause(0.3)
        if let shotPrefix { shot("\(shotPrefix)-sending") }
        let accepted = text(containing: expect)
        let refused = text(containing: "청약이 거부됐어요")
        let deadline = Date().addingTimeInterval(40)
        while Date() < deadline && !accepted.exists && !refused.exists { pause(0.5) }
        let ok = accepted.exists
        if !ok && !allowRefusal { XCTFail("결과 화면이 뜨지 않음: \(expect)") }
        pause(1)
        if let shotPrefix { shot("\(shotPrefix)-done") }
        tap(app.buttons["order-done"], "확인")
        pause(1)
        return ok
    }

    /// Screens only, nothing changes on chain except a document check. Used for light and dark captures.
    func testTour() {
        XCTAssertTrue(text(containing: "보유 상품").waitForExistence(timeout: 30), "홈이 뜨지 않음")
        pause(1.5)
        shot("home")
        app.swipeUp()
        pause(0.8)
        shot("home-offers")
        app.swipeUp()
        pause(0.8)
        shot("home-operating")

        // A product taking subscriptions opens on its issuance.
        openAsset(2)
        shot("offer")
        app.swipeUp()
        pause(0.8)
        shot("offer-timeline")
        tapRevealed(app.buttons["doc-check-all"], "모두 대조")
        XCTAssertTrue(app.otherElements["doc-result-0"].waitForExistence(timeout: 20) || text(containing: "일치").waitForExistence(timeout: 5), "서류 대조 결과가 없음")
        XCTAssertFalse(text(containing: "불일치").exists, "서류 해시가 맞지 않음")
        pause(0.8)
        shot("offer-documents")
        app.swipeUp()
        pause(0.8)
        shot("offer-supply")
        tap(app.buttons["order-open"], "청약하기")
        XCTAssertTrue(app.buttons["order-next"].waitForExistence(timeout: 10))
        tap(app.buttons["+100좌"], "+100좌")
        pause(0.6)
        shot("order-quantity")
        tap(app.buttons["order-next"], "다음")
        XCTAssertTrue(app.buttons["order-confirm"].waitForExistence(timeout: 10))
        pause(0.6)
        shot("order-confirm")
        tap(app.navigationBars.buttons.firstMatch, "주문 뒤로")
        pause(0.5)
        tap(app.navigationBars.buttons.firstMatch, "주문 닫기")
        pause(1)
        goBack()

        // A product paying out opens on its performance.
        openAsset(0)
        shot("product")
        app.swipeUp()
        pause(0.8)
        shot("product-performance")
        tap(app.buttons["detail-tab-배당"], "배당 탭")
        pause(0.8)
        shot("product-payouts")
        tap(app.buttons["detail-tab-매매"], "매매 탭")
        pause(0.8)
        shot("product-market")
        app.swipeUp()
        pause(0.8)
        shot("product-market-lower")
        tap(app.buttons["detail-tab-검증"], "검증 탭")
        pause(0.8)
        shot("product-verification")
        if app.otherElements["trust-card"].waitForExistence(timeout: 3) {
            reveal(app.otherElements["trust-card"], "신뢰 이력")
            pause(0.6)
            shot("product-trust")
        }

        // The verification scene of a day the meter over-reported and the verifiers corrected.
        // Report 8 is the seeded day whose meter over-reported and was corrected (hourly files exist).
        var corrected = app.buttons["report-row-8"]
        if !corrected.waitForExistence(timeout: 3) || !corrected.label.contains("정정 전 편차") {
            corrected = app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "정정 전 편차")).firstMatch
        }
        if reveal(corrected, "정정된 실적", timeout: 10) {
            corrected.tap()
            XCTAssertTrue(app.otherElements["verification-scene"].waitForExistence(timeout: 10)
                || app.staticTexts["그날 일사량으로 다시 계산"].waitForExistence(timeout: 5), "검증 장면이 뜨지 않음")
            pause(2.0)
            shot("verification-scene-corrected")
            app.swipeUp()
            pause(0.6)
            shot("verification-scene-details")
            tap(app.buttons["닫기"], "실적 닫기")
            pause(0.8)
        }
        // A report the verifiers held.
        // Report 19 is the seeded day left held.
        var held = app.buttons["report-row-19"]
        if !held.waitForExistence(timeout: 3) || !held.label.contains("확인 필요") {
            held = app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "확인 필요")).firstMatch
        }
        if held.waitForExistence(timeout: 3), reveal(held, "보류된 실적", timeout: 5) {
            held.tap()
            pause(2.0)
            shot("verification-scene-held")
            tap(app.buttons["닫기"], "실적 닫기")
            pause(0.8)
        }

        tapRevealed(app.buttons["detail-tab-정보"], "정보 탭")
        pause(0.8)
        shot("product-info")
        if app.otherElements["reserve-card"].waitForExistence(timeout: 3) {
            reveal(app.otherElements["reserve-card"], "운용사 보증금")
            pause(0.6)
            shot("product-reserve")
        }
        goBack()

        // The ship: fuel against the recomputed baseline.
        app.swipeDown()
        openAsset(1)
        tapRevealed(app.buttons["detail-tab-검증"], "검증 탭")
        pause(0.8)
        let leg = app.buttons["report-row-7"]
        if reveal(leg, "정산된 항차", timeout: 10) {
            leg.tap()
            pause(2.0)
            shot("verification-scene-ship")
            tap(app.buttons["닫기"], "실적 닫기")
            pause(0.8)
        }
        goBack()

        openTab("상품")
        shot("products")
        // A product that reached maturity, when the chain has one.
        if app.buttons["product-row-4"].waitForExistence(timeout: 3) {
            openAsset(4)
            shot("redeemed")
            tap(app.buttons["detail-tab-정보"], "정보 탭")
            pause(0.8)
            app.swipeUp()
            pause(0.8)
            shot("redeemed-timeline")
            goBack()
        }
        openTab("내 자산")
        shot("my")
        app.swipeUp()
        pause(0.8)
        shot("my-lower")
        app.swipeUp()
        pause(0.8)
        shot("my-subscriptions")
        openTab("소식")
        shot("news")
        openTab("전체")
        shot("more")
        tapRevealed(app.buttons["open-console"], "데모 콘솔")
        pause(1.2)
        shot("console")
    }

    func testInvestorAndProcess() {
        XCTAssertTrue(text(containing: "보유 상품").waitForExistence(timeout: 30), "홈이 뜨지 않음")
        pause(1)
        tapRevealed(app.buttons["faucet"], "채우기")
        expectBanner("들어왔습니다", shotName: "faucet")

        // Subscribe to an open offering: the money waits in escrow.
        openAsset(2)
        subscribe(["1", "0", "0"], shotPrefix: "order", expect: "청약이 접수됐어요")
        shot("offer-after-order")
        goBack()
        openTab("내 자산")
        reveal(text(containing: "청약 내역"), "청약 내역")
        app.swipeUp()
        pause(0.8)
        shot("my-subscriptions")

        // Buy from the cheapest sell order: payment and units move in one transaction.
        openTab("홈")
        openAsset(0)
        tap(app.buttons["detail-tab-매매"], "매매 탭")
        pause(1)
        shot("market")
        tap(app.buttons["order-open"], "매수")
        XCTAssertTrue(app.buttons["order-next"].waitForExistence(timeout: 10), "매수 화면이 뜨지 않음")
        for digit in ["1", "0", "0"] { tap(app.buttons["key-\(digit)"], digit) }
        pause(0.6)
        if !app.buttons["order-next"].isEnabled {
            // Another run may have used up this listing or the retail limit; buy 10 instead.
            tap(app.buttons["key-delete"], "지우기")
        }
        shot("buy-quantity")
        tap(app.buttons["order-next"], "다음")
        XCTAssertTrue(app.buttons["order-confirm"].waitForExistence(timeout: 10))
        pause(0.6)
        shot("buy-confirm")
        tap(app.buttons["order-confirm"], "매수 확인")
        pause(0.3)
        shot("buy-sending")
        XCTAssertTrue(text(containing: "매수가 체결됐어요").waitForExistence(timeout: 40), "체결 화면이 뜨지 않음")
        pause(1)
        shot("buy-done")
        tap(app.buttons["order-done"], "확인")
        pause(1.2)

        // Post a sell order, see it in the book, then cancel it.
        tap(app.buttons["trade-sell"], "매도")
        XCTAssertTrue(app.buttons["sell-submit"].waitForExistence(timeout: 10), "매도 화면이 뜨지 않음")
        tap(app.buttons["sell-price-plus"], "가격 올리기")
        tap(app.buttons["sell-price-plus"], "가격 올리기")
        for digit in ["5", "0"] { tap(app.buttons["key-\(digit)"], digit) }
        pause(0.6)
        shot("sell")
        tap(app.buttons["sell-submit"], "매도 주문")
        expectBanner("매도 주문했습니다", shotName: "sell-listed")
        reveal(app.buttons["cancel-listing"], "주문 취소")
        pause(0.6)
        shot("market-mine")
        app.buttons["cancel-listing"].tap()
        expectBanner("매도 주문을 취소했습니다", shotName: "sell-cancelled")
        goBack()

        // Operations on a product paying out: check, settle, catch an inflated report.
        openConsole()
        shot("console")
        if !app.buttons["대조"].firstMatch.waitForExistence(timeout: 3) {
            tapRevealed(app.buttons["다음 실적 제출"], "다음 실적 제출")
            expectBanner("실적 제출", shotName: "console-submitted")
        }
        tapRevealed(app.buttons["대조"].firstMatch, "대조", timeout: 20)
        expectBanner("통과", shotName: "console-passed")
        tapRevealed(app.buttons["정산"].firstMatch, "정산", timeout: 20)
        expectBanner("정산했습니다", shotName: "console-settled")
        tapRevealed(app.buttons["부풀린 실적 제출"], "부풀린 실적 제출")
        expectBanner("부풀린 값", shotName: "console-inflated")
        tapRevealed(app.buttons["대조"].firstMatch, "대조", timeout: 20)
        expectBanner("정산 보류", shotName: "console-held")
        tapRevealed(app.buttons["고쳐 승인"].firstMatch, "고쳐 승인", timeout: 20)
        expectBanner("고쳐 승인했습니다", shotName: "console-corrected")
        tapRevealed(app.buttons["총량 대사"].firstMatch, "총량 대사")
        expectBanner("일치함을 기록했습니다", shotName: "console-attested")
        // A figure changed after the meter signed it never gets on chain.
        tapRevealed(app.buttons["console-tamper"], "값 바꿔 제출")
        expectBanner("서명한 값과 달라", shotName: "console-tampered")

        // A new issuance from filing to allocation, with a three-minute subscription period.
        tapRevealed(app.buttons["console-new-asset"], "새 상품 등록")
        XCTAssertTrue(app.buttons["new-asset-submit"].waitForExistence(timeout: 10), "등록 화면이 뜨지 않음")
        pause(1)
        shot("new-asset")
        tap(app.buttons["new-asset-submit"], "등록")
        expectBanner("서류를 등록했습니다", shotName: "console-filed")
        let nameLabel = app.staticTexts["console-asset-name"]
        XCTAssertTrue(nameLabel.waitForExistence(timeout: 10))
        let newName = nameLabel.label
        XCTAssertTrue(newName.contains("데모"), "새 상품이 선택되지 않음: \(newName)")
        tapRevealed(app.buttons["발행 심사 승인"], "발행 심사 승인")
        expectBanner("청약 기간이 열렸습니다", shotName: "console-approved")

        // 김민지 asks for 600, 한빛자산운용 for 1,000, against 1,000 on offer: allocated pro rata.
        tapRevealed(app.buttons["console-open-product"], "투자자 화면에서 보기")
        XCTAssertTrue(app.buttons["order-open"].waitForExistence(timeout: 15))
        pause(1)
        shot("new-offer")
        let open = subscribe(["6", "0", "0"], shotPrefix: "new", expect: "청약이 접수됐어요", allowRefusal: true)
        goBack()
        guard open else {
            // The local validator's clock can fall far behind the wall clock (for example after the
            // Mac slept). The server stamps periods with wall-clock time, so the chain still sees the
            // new period as not started and refuses. Check allocation on what is already issued instead.
            XCTContext.runActivity(named: "체인 시계가 실제 시각보다 늦어 새 청약이 거부됨: 기존 배정 기록으로 확인") { _ in }
            openTab("내 자산")
            reveal(text(containing: "좌 배정"), "배정 기록")
            pause(0.8)
            shot("my-allocated")
            openTab("홈")
            app.swipeDown()
            pause(0.5)
            shot("home-after")
            tapRevealed(app.buttons["claim-all"], "배당 받기")
            expectBanner("받았습니다", shotName: "claimed")
            return
        }
        switchAccount("investorC")
        openConsole()
        tapRevealed(app.buttons["console-open-product"], "투자자 화면에서 보기")
        XCTAssertTrue(app.buttons["order-open"].waitForExistence(timeout: 15))
        subscribe(["1", "0", "0", "0"], shotPrefix: "pro", expect: "청약이 접수됐어요")
        goBack()
        switchAccount("investorA")
        openConsole()
        XCTAssertEqual(app.staticTexts["console-asset-name"].label, newName, "콘솔 선택이 바뀜")

        // Close and allocate once the period is over.
        let finalize = app.buttons["console-finalize"]
        reveal(finalize, "청약 마감·배정")
        shot("console-waiting")
        let enabled = expectation(for: NSPredicate(format: "isEnabled == true"), evaluatedWith: finalize)
        wait(for: [enabled], timeout: 240)
        reveal(finalize, "청약 마감·배정")
        finalize.tap()
        expectBanner("발행했습니다", shotName: "console-allocated", timeout: 90)

        // The investor side: allocation, refund, news, collecting the dividend.
        openTab("내 자산")
        XCTAssertTrue(text(containing: newName).waitForExistence(timeout: 20), "새 상품 보유가 보이지 않음")
        reveal(text(containing: "375좌 배정"), "375좌 배정")
        pause(0.8)
        shot("my-allocated")
        openTab("소식")
        shot("news-after")
        openTab("홈")
        app.swipeDown()
        pause(0.5)
        shot("home-after")
        tapRevealed(app.buttons["claim-all"], "배당 받기")
        expectBanner("받았습니다", shotName: "claimed")
    }

    func testUnapprovedWalletIsRefused() {
        XCTAssertTrue(text(containing: "보유 상품").waitForExistence(timeout: 30))
        switchAccount("investorD")
        openTab("홈")
        openAsset(2)
        tap(app.buttons["order-open"], "청약하기")
        XCTAssertTrue(app.buttons["order-next"].waitForExistence(timeout: 10))
        tap(app.buttons["+100좌"], "+100좌")
        pause(0.6)
        shot("refused-quantity")
        tap(app.buttons["order-next"], "다음")
        tap(app.buttons["order-confirm"], "청약 확인")
        XCTAssertTrue(text(containing: "청약이 거부됐어요").waitForExistence(timeout: 40), "거부 화면이 뜨지 않음")
        pause(1)
        shot("refused")
        tap(app.buttons["order-done"], "닫기")
        pause(1)
        goBack()

        // Buying from a holder is refused the same way.
        openTab("홈")
        openAsset(0)
        tap(app.buttons["order-open"], "매수")
        XCTAssertTrue(app.buttons["order-next"].waitForExistence(timeout: 10))
        tap(app.buttons["+10좌"], "+10좌")
        pause(0.6)
        tap(app.buttons["order-next"], "다음")
        tap(app.buttons["order-confirm"], "매수 확인")
        XCTAssertTrue(text(containing: "매수가 거부됐어요").waitForExistence(timeout: 40), "매수 거부 화면이 뜨지 않음")
        pause(1)
        shot("buy-refused")
        tap(app.buttons["order-done"], "닫기")
        pause(1)
        goBack()
        // Leave the app on the usual account.
        switchAccount("investorA")
    }
}

// MARK: Demo video takes
//
// Slow, paused walkthroughs for screen recording. Each tap is logged with the wall-clock time and
// the touch point (in points) to SHOT_DIR/taps-<take>.txt, so the video can draw a touch marker.
extension WalkthroughTests {
    private func logTap(_ element: XCUIElement, _ what: String) {
        let f = element.frame
        let line = String(format: "%.3f %.1f %.1f %@\n", Date().timeIntervalSince1970, f.midX, f.midY, what)
        let url = URL(fileURLWithPath: shotDir).appendingPathComponent("taps-\(demoTake).txt")
        if let h = try? FileHandle(forWritingTo: url) {
            h.seekToEndOfFile(); h.write(line.data(using: .utf8)!); try? h.close()
        } else {
            try? line.write(to: url, atomically: true, encoding: .utf8)
        }
    }

    private func mark(_ what: String) {
        let line = String(format: "%.3f -1 -1 %@\n", Date().timeIntervalSince1970, what)
        let url = URL(fileURLWithPath: shotDir).appendingPathComponent("taps-\(demoTake).txt")
        if let h = try? FileHandle(forWritingTo: url) {
            h.seekToEndOfFile(); h.write(line.data(using: .utf8)!); try? h.close()
        } else {
            try? line.write(to: url, atomically: true, encoding: .utf8)
        }
    }

    private var demoTake: String { ProcessInfo.processInfo.environment["DEMO_TAKE"] ?? "take" }

    private func demoTap(_ element: XCUIElement, _ what: String, timeout: TimeInterval = 20) {
        guard element.waitForExistence(timeout: timeout) else { XCTFail("찾지 못함: \(what)"); return }
        logTap(element, what)
        pause(0.35)
        element.tap()
    }

    /// Scrolls slowly until the element sits in the upper middle of the screen.
    private func bringIntoView(_ element: XCUIElement, _ what: String, low: CGFloat = 0.22, high: CGFloat = 0.62) {
        guard element.waitForExistence(timeout: 15) else { XCTFail("찾지 못함: \(what)"); return }
        let window = app.windows.firstMatch.frame
        var tries = 0
        while tries < 16 {
            let y = element.frame.midY / window.height
            if y >= low && y <= high && element.isHittable { break }
            let target = (low + high) / 2
            var dy = (y - target) * window.height
            dy = max(-330, min(330, dy))
            if abs(dy) < 24 { break }
            let start = app.windows.firstMatch.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: dy > 0 ? 0.7 : 0.3))
            start.press(forDuration: 0.05, thenDragTo: start.withOffset(CGVector(dx: 0, dy: -dy)),
                        withVelocity: .slow, thenHoldForDuration: 0.2)
            pause(0.5)
            tries += 1
        }
    }

    private func slowScroll(_ dy: CGFloat) {
        let start = app.windows.firstMatch.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: dy > 0 ? 0.72 : 0.3))
        start.press(forDuration: 0.05, thenDragTo: start.withOffset(CGVector(dx: 0, dy: -dy)),
                    withVelocity: .slow, thenHoldForDuration: 0.2)
    }

    private func waitBanner(_ fragment: String, hold: Double, timeout: TimeInterval = 40) {
        XCTAssertTrue(text(containing: fragment).waitForExistence(timeout: timeout), "알림이 뜨지 않음: \(fragment)")
        mark("banner \(fragment)")
        pause(hold)
    }

    /// Take 1: an investor reads the evidence behind a payout and buys from another holder.
    func testDemoInvestor() {
        XCTAssertTrue(text(containing: "보유 상품").waitForExistence(timeout: 30), "홈이 뜨지 않음")
        pause(1.0)
        mark("start")
        pause(3.0)
        let row = app.buttons["asset-row-0"]
        bringIntoView(row, "상품 0", low: 0.3, high: 0.7)
        pause(1.0)
        demoTap(row, "상품 0")
        XCTAssertTrue(app.buttons["order-open"].waitForExistence(timeout: 15))
        mark("product")
        pause(3.0)
        demoTap(app.buttons["detail-tab-검증"], "검증 탭")
        pause(2.0)
        bringIntoView(app.otherElements["carbon-value-card"], "탄소 가치", low: 0.2, high: 0.5)
        mark("carbon")
        pause(3.5)
        bringIntoView(app.otherElements["trust-card"], "신뢰 이력", low: 0.2, high: 0.5)
        mark("trust")
        pause(4.0)
        let passed = app.buttons[ProcessInfo.processInfo.environment["DEMO_PASSED_ROW"] ?? "report-row-17"]
        bringIntoView(passed, "통과한 실적", low: 0.3, high: 0.6)
        pause(1.0)
        demoTap(passed, "통과한 실적")
        XCTAssertTrue(app.otherElements["verification-scene"].waitForExistence(timeout: 10), "검증 장면이 뜨지 않음")
        mark("scene")
        pause(8.0)
        demoTap(app.buttons["닫기"], "닫기")
        pause(1.2)
        let info = app.buttons["detail-tab-정보"]
        if !info.isHittable { bringIntoView(info, "정보 탭", low: 0.05, high: 0.5) }
        demoTap(info, "정보 탭")
        pause(1.5)
        bringIntoView(app.otherElements["reserve-card"], "운용사 보증금", low: 0.2, high: 0.5)
        mark("reserve")
        pause(5.0)
        let market = app.buttons["detail-tab-매매"]
        if !market.isHittable { bringIntoView(market, "매매 탭", low: 0.05, high: 0.5) }
        demoTap(market, "매매 탭")
        mark("market")
        pause(3.0)
        demoTap(app.buttons["order-open"], "매수")
        XCTAssertTrue(app.buttons["order-next"].waitForExistence(timeout: 10), "매수 화면이 뜨지 않음")
        pause(1.2)
        for digit in ["1", "0", "0"] { demoTap(app.buttons["key-\(digit)"], digit); pause(0.25) }
        pause(1.2)
        demoTap(app.buttons["order-next"], "다음")
        XCTAssertTrue(app.buttons["order-confirm"].waitForExistence(timeout: 10))
        mark("confirm")
        pause(3.0)
        demoTap(app.buttons["order-confirm"], "매수 확인")
        XCTAssertTrue(text(containing: "매수가 체결됐어요").waitForExistence(timeout: 40), "체결 화면이 뜨지 않음")
        mark("bought")
        pause(4.5)
        demoTap(app.buttons["order-done"], "확인")
        pause(2.0)
        mark("end")
    }

    /// Take 2: an inflated report is held, corrected by two verifiers and charged to the operator's reserve.
    func testDemoProcess() {
        XCTAssertTrue(text(containing: "보유 상품").waitForExistence(timeout: 30), "홈이 뜨지 않음")
        pause(1.0)
        mark("start")
        pause(1.0)
        demoTap(app.tabBars.buttons["전체"], "전체 탭")
        pause(1.2)
        let console = app.buttons["open-console"]
        bringIntoView(console, "데모 콘솔", low: 0.2, high: 0.75)
        demoTap(console, "데모 콘솔")
        pause(1.5)
        mark("console")
        let inflate = app.buttons["부풀린 실적 제출"]
        bringIntoView(inflate, "부풀린 실적 제출", low: 0.35, high: 0.7)
        mark("collector")
        pause(2.0)
        demoTap(inflate, "부풀린 실적 제출")
        waitBanner("부풀린 값", hold: 3.5)
        let verify = app.buttons["대조"].firstMatch
        bringIntoView(verify, "대조", low: 0.3, high: 0.7)
        mark("verifier")
        pause(1.5)
        demoTap(verify, "대조")
        waitBanner("정산 보류", hold: 3.5)

        // The held report's verification scene, on the investor's product screen.
        demoTap(app.tabBars.buttons["홈"], "홈 탭")
        pause(1.0)
        let row = app.buttons["asset-row-0"]
        bringIntoView(row, "상품 0", low: 0.3, high: 0.7)
        demoTap(row, "상품 0")
        XCTAssertTrue(app.buttons["order-open"].waitForExistence(timeout: 15))
        pause(1.0)
        demoTap(app.buttons["detail-tab-검증"], "검증 탭")
        pause(1.0)
        let held = app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH %@ AND label CONTAINS %@", "report-row-", "확인 필요")).firstMatch
        bringIntoView(held, "보류된 실적", low: 0.3, high: 0.6)
        let heldId = held.identifier
        pause(0.8)
        demoTap(held, "보류된 실적")
        XCTAssertTrue(app.otherElements["verification-scene"].waitForExistence(timeout: 10), "검증 장면이 뜨지 않음")
        mark("held-scene")
        pause(8.0)
        demoTap(app.buttons["닫기"], "닫기")
        pause(1.0)
        demoTap(app.navigationBars.buttons.firstMatch, "뒤로")
        pause(1.0)
        demoTap(app.tabBars.buttons["전체"], "전체 탭")
        pause(1.5)

        // Two verifiers correct it; the over-claim is charged to the operator's reserve.
        let fix = app.buttons["고쳐 승인"].firstMatch
        bringIntoView(fix, "고쳐 승인", low: 0.3, high: 0.7)
        mark("fix")
        pause(1.5)
        demoTap(fix, "고쳐 승인")
        waitBanner("고쳐 승인했습니다", hold: 4.5)
        demoTap(app.tabBars.buttons["홈"], "홈 탭")
        pause(1.0)
        bringIntoView(row, "상품 0", low: 0.3, high: 0.7)
        demoTap(row, "상품 0")
        XCTAssertTrue(app.buttons["order-open"].waitForExistence(timeout: 15))
        pause(1.0)
        demoTap(app.buttons["detail-tab-검증"], "검증 탭")
        pause(1.0)
        let fixed = app.buttons[heldId]
        bringIntoView(fixed, "고친 실적", low: 0.3, high: 0.6)
        pause(0.8)
        demoTap(fixed, "고친 실적")
        XCTAssertTrue(app.otherElements["verification-scene"].waitForExistence(timeout: 10), "검증 장면이 뜨지 않음")
        mark("fixed-scene")
        pause(8.0)
        demoTap(app.buttons["닫기"], "닫기")
        pause(1.0)
        demoTap(app.navigationBars.buttons.firstMatch, "뒤로")
        pause(1.0)
        demoTap(app.tabBars.buttons["전체"], "전체 탭")
        pause(1.5)

        // A figure changed after the meter signed it never gets on chain.
        let tamper = app.buttons["console-tamper"]
        bringIntoView(tamper, "값 바꿔 제출", low: 0.35, high: 0.7)
        mark("tamper")
        pause(1.5)
        demoTap(tamper, "값 바꿔 제출")
        waitBanner("서명한 값과 달라", hold: 4.5)
        mark("end")
    }
}
