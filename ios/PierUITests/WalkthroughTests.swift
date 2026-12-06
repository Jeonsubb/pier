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

    private func openProduct(_ id: Int) {
        let card = app.buttons["offer-card-\(id)"]
        XCTAssertTrue(card.waitForExistence(timeout: 20), "상품 카드가 없음")
        card.tap()
        XCTAssertTrue(app.buttons["order-open"].waitForExistence(timeout: 15), "상품 화면이 뜨지 않음")
        pause(1)
    }

    /// Screens only, nothing changes on chain. Used for light and dark captures.
    func testTour() {
        XCTAssertTrue(text(containing: "보유 상품").waitForExistence(timeout: 30), "홈이 뜨지 않음")
        pause(1.5)
        shot("home")
        app.swipeUp()
        pause(0.8)
        shot("home-offers")
        openProduct(0)
        shot("product")
        app.swipeUp()
        pause(0.8)
        shot("product-performance")
        tap(app.buttons["detail-tab-배당"], "배당 탭")
        pause(0.8)
        shot("product-payouts")
        tap(app.buttons["detail-tab-검증"], "검증 탭")
        pause(0.8)
        shot("product-verification")
        tap(app.buttons["detail-tab-정보"], "정보 탭")
        pause(0.8)
        shot("product-info")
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
        openTab("상품")
        shot("products")
        openTab("내 자산")
        shot("my")
        app.swipeUp()
        pause(0.8)
        shot("my-lower")
        openTab("소식")
        shot("news")
        openTab("전체")
        shot("more")
        tap(app.buttons["open-console"], "데모 콘솔")
        pause(1.2)
        shot("console")
    }

    func testInvestorAndProcess() {
        XCTAssertTrue(text(containing: "보유 상품").waitForExistence(timeout: 30), "홈이 뜨지 않음")
        pause(1)

        // Subscribe: keypad, confirm, result
        app.swipeUp()
        openProduct(0)
        tap(app.buttons["order-open"], "청약하기")
        XCTAssertTrue(app.buttons["order-next"].waitForExistence(timeout: 10))
        tap(app.buttons["key-1"], "1")
        tap(app.buttons["key-0"], "0")
        tap(app.buttons["key-0"], "0")
        pause(0.6)
        shot("order-quantity")
        tap(app.buttons["order-next"], "다음")
        tap(app.buttons["order-confirm"], "청약 확인")
        XCTAssertTrue(text(containing: "청약이 완료됐어요").waitForExistence(timeout: 40), "청약 완료 화면이 뜨지 않음")
        pause(1)
        shot("order-done")
        tap(app.buttons["order-done"], "확인")
        pause(1)
        shot("product-after-order")
        goBack()

        // Console: check the waiting report, settle, then catch an inflated one
        openTab("전체")
        tap(app.buttons["open-console"], "데모 콘솔")
        pause(1.2)
        shot("console")
        // Make sure there is an honest report waiting to be checked.
        if !app.buttons["대조"].firstMatch.waitForExistence(timeout: 3) {
            tap(app.buttons["다음 실적 제출"], "다음 실적 제출")
            expectBanner("실적 제출", shotName: "console-submitted")
        }
        tap(app.buttons["대조"].firstMatch, "대조", timeout: 20)
        expectBanner("통과", shotName: "console-passed")
        tap(app.buttons["정산"].firstMatch, "정산", timeout: 20)
        expectBanner("정산했습니다", shotName: "console-settled")
        tap(app.buttons["부풀린 실적 제출"], "부풀린 실적 제출")
        expectBanner("부풀린 값", shotName: "console-inflated")
        tap(app.buttons["대조"].firstMatch, "대조", timeout: 20)
        expectBanner("정산 보류", shotName: "console-held")
        app.swipeUp()
        pause(0.8)
        shot("console-verifier")
        tap(app.buttons["고쳐 승인"].firstMatch, "고쳐 승인", timeout: 20)
        expectBanner("고쳐 승인했습니다", shotName: "console-corrected")

        // The investor side: news, then collecting the dividend
        openTab("소식")
        shot("news-after")
        openTab("홈")
        shot("home-after")
        tap(app.buttons["claim-all"], "배당 받기")
        expectBanner("받았습니다", shotName: "claimed")
        openTab("내 자산")
        app.swipeUp()
        pause(0.8)
        shot("my-history")
    }

    func testUnapprovedWalletIsRefused() {
        XCTAssertTrue(text(containing: "보유 상품").waitForExistence(timeout: 30))
        openTab("전체")
        tap(app.buttons["account-investorD"], "미승인 계좌")
        pause(2.5)
        openTab("홈")
        app.swipeUp()
        openProduct(0)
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
    }
}
