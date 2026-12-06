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

    func testInvestorAndProcess() {
        // Home
        XCTAssertTrue(text(containing: "투자할 수 있는 자산").waitForExistence(timeout: 30), "홈이 뜨지 않음")
        pause(1)
        shot("home")

        // Asset detail
        tap(app.buttons["asset-card-0"], "자산 카드")
        XCTAssertTrue(app.buttons["청약하기"].waitForExistence(timeout: 15))
        pause(1)
        shot("asset")
        app.swipeUp()
        pause(0.8)
        shot("asset-reports")
        tap(app.segmentedControls.buttons["배당"], "배당 탭")
        pause(0.8)
        shot("asset-payouts")
        tap(app.segmentedControls.buttons["정보"], "정보 탭")
        pause(0.8)
        shot("asset-info")

        // Subscribe
        tap(app.buttons["청약하기"], "청약하기")
        XCTAssertTrue(button(endingWith: "원 청약").waitForExistence(timeout: 10))
        pause(1)
        shot("buy-sheet")
        tap(button(endingWith: "원 청약"), "청약 확인")
        expectBanner("청약했습니다", shotName: "bought")
        goBack()

        // My assets
        openTab("내 자산")
        shot("my")
        app.swipeUp()
        pause(0.8)
        shot("my-history")

        // Process: check the waiting report, settle, then catch an inflated one
        openTab("진행 과정")
        shot("process")
        tap(app.buttons["대조"].firstMatch, "대조", timeout: 20)
        expectBanner("통과", shotName: "process-passed")
        tap(app.buttons["정산"].firstMatch, "정산", timeout: 20)
        expectBanner("정산했습니다", shotName: "process-settled")
        tap(app.buttons["부풀린 실적 제출"], "부풀린 실적 제출")
        expectBanner("부풀린 값", shotName: "process-inflated")
        tap(app.buttons["대조"].firstMatch, "대조", timeout: 20)
        expectBanner("정산 보류", shotName: "process-held")
        app.swipeUp()
        pause(0.8)
        shot("process-verifier")
        tap(app.buttons["고쳐 승인"].firstMatch, "고쳐 승인", timeout: 20)
        expectBanner("고쳐 승인했습니다", shotName: "process-corrected")
        app.swipeUp()
        pause(0.8)
        shot("process-operator")
        app.swipeUp()
        pause(0.8)
        shot("process-records")

        // The dividend shows up on the investor side
        openTab("홈")
        shot("home-after")
        tap(app.buttons["받기"].firstMatch, "배당 받기")
        expectBanner("받았습니다", shotName: "claimed")

        // More
        openTab("전체")
        shot("more")
        app.swipeUp()
        pause(0.8)
        shot("more-2")
    }

    func testUnapprovedWalletIsRefused() {
        XCTAssertTrue(text(containing: "투자할 수 있는 자산").waitForExistence(timeout: 30))
        openTab("전체")
        tap(app.buttons.containing(NSPredicate(format: "label CONTAINS %@", "지갑 D")).firstMatch, "지갑 D")
        pause(2)
        openTab("홈")
        tap(app.buttons["asset-card-0"], "자산 카드")
        tap(app.buttons["청약하기"], "청약하기")
        XCTAssertTrue(button(endingWith: "원 청약").waitForExistence(timeout: 10))
        pause(1)
        shot("refused-sheet")
        tap(button(endingWith: "원 청약"), "청약 확인")
        expectBanner("승인", shotName: "refused")
    }
}
