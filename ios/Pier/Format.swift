import Foundation
import SwiftUI

enum Fmt {
    private static let decimal: NumberFormatter = {
        let f = NumberFormatter()
        f.numberStyle = .decimal
        f.locale = Locale(identifier: "ko_KR")
        f.maximumFractionDigits = 0
        return f
    }()

    static func number(_ value: Int) -> String {
        decimal.string(from: NSNumber(value: value)) ?? "\(value)"
    }

    static func won(_ value: Int) -> String { "\(number(value))원" }

    /// Large amounts the way they are spoken: 6억 원, 5.2억 원, 1,234만 원.
    static func compactWon(_ value: Int) -> String {
        if value >= 100_000_000 {
            let eok = Double(value) / 100_000_000
            return eok == eok.rounded() ? "\(Int(eok))억 원" : String(format: "%.1f억 원", eok)
        }
        if value >= 10_000_000 {
            return "\(number(value / 10_000))만 원"
        }
        return won(value)
    }

    /// 0.099 becomes "9.9%".
    static func pct(_ ratio: Double, digits: Int = 1) -> String {
        String(format: "%.\(digits)f%%", ratio * 100)
    }

    /// How often the asset pays out.
    static func cycle(_ assetType: Int) -> String {
        switch assetType {
        case 0: return "매일 정산"
        case 1: return "항차마다 정산"
        default: return "기간마다 정산"
        }
    }

    /// Day heading for a feed: 오늘, 어제, or the date.
    static func dayHeading(_ unix: Int) -> String {
        let date = Date(timeIntervalSince1970: TimeInterval(unix))
        if Calendar.current.isDateInToday(date) { return "오늘" }
        if Calendar.current.isDateInYesterday(date) { return "어제" }
        let f = DateFormatter()
        f.locale = Locale(identifier: "ko_KR")
        f.dateFormat = "M월 d일"
        return f.string(from: date)
    }

    static func units(_ value: Int) -> String { "\(number(value))좌" }

    static func percent(bps: Int) -> String {
        let value = Double(bps) / 100
        return value == value.rounded() ? "\(Int(value))%" : String(format: "%.1f%%", value)
    }

    static func yield(_ asset: Asset) -> String {
        guard let y = asset.annualYield else { return "집계 중" }
        return String(format: "연 %.1f%%", y * 100)
    }

    /// Unit 0 is Wh, shown as kWh. Unit 1 is kg of fuel, shown as tonnes.
    static func metric(_ value: Int, unit: Int) -> String {
        switch unit {
        case 0: return String(format: "%@ kWh", grouped(Double(value) / 1000, digits: 1))
        case 1: return String(format: "%@ t", grouped(Double(value) / 1000, digits: 2))
        default: return number(value)
        }
    }

    static func metricName(_ unit: Int) -> String {
        unit == 0 ? "발전량" : unit == 1 ? "연료 절감량" : "실적"
    }

    private static func grouped(_ value: Double, digits: Int) -> String {
        let f = NumberFormatter()
        f.numberStyle = .decimal
        f.locale = Locale(identifier: "ko_KR")
        f.maximumFractionDigits = digits
        return f.string(from: NSNumber(value: value)) ?? "\(value)"
    }

    private static let seoul = TimeZone(identifier: "Asia/Seoul") ?? .current

    static func day(_ unix: Int) -> String {
        let f = DateFormatter()
        f.locale = Locale(identifier: "ko_KR")
        f.timeZone = seoul
        f.dateFormat = "M. d."
        return f.string(from: Date(timeIntervalSince1970: TimeInterval(unix)))
    }

    /// A date with the year, for dates far off: "2046. 12. 8."
    static func fullDay(_ unix: Int) -> String {
        let f = DateFormatter()
        f.locale = Locale(identifier: "ko_KR")
        f.timeZone = seoul
        f.dateFormat = "yyyy. M. d."
        return f.string(from: Date(timeIntervalSince1970: TimeInterval(unix)))
    }

    /// One calendar day shows as a date; anything else as a range.
    static func period(_ start: Int, _ end: Int) -> String {
        end - start == 86_400 ? day(start) : "\(day(start)) ~ \(day(end))"
    }

    static func clock(_ unix: Int) -> String {
        guard unix > 0 else { return "" }
        let date = Date(timeIntervalSince1970: TimeInterval(unix))
        let f = DateFormatter()
        f.locale = Locale(identifier: "ko_KR")
        f.timeZone = seoul
        f.dateFormat = Calendar.current.isDateInToday(date) ? "HH:mm" : "M. d. HH:mm"
        return f.string(from: date)
    }

    static func assetType(_ type: Int) -> String {
        switch type {
        case 0: return "지붕 태양광"
        case 1: return "선박 절감 장치"
        case 2: return "창고 재고"
        default: return "기타"
        }
    }

    static func splitRole(_ role: Int) -> String {
        switch role {
        case 0: return "운용사"
        case 1: return "선주"
        case 2: return "용선자"
        default: return "기타"
        }
    }

    /// Time left until `end`: "D-7", "5시간 남음", "2분 남음", or "마감".
    static func timeLeft(_ end: Int, now: Int = Wall.now) -> String {
        let left = end - now
        if left <= 0 { return "마감" }
        if left < 3_600 { return "\(max(1, (left + 59) / 60))분 남음" }
        if left < 86_400 { return "\(left / 3_600)시간 남음" }
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = seoul
        let from = calendar.startOfDay(for: Date(timeIntervalSince1970: TimeInterval(now)))
        let to = calendar.startOfDay(for: Date(timeIntervalSince1970: TimeInterval(end)))
        let days = calendar.dateComponents([.day], from: from, to: to).day ?? 0
        return days <= 0 ? "오늘 마감" : "D-\(days)"
    }

    /// End of an offering: "12. 14. 23:59", or just the time when it is today.
    static func deadline(_ unix: Int) -> String {
        guard unix > 0 else { return "" }
        let date = Date(timeIntervalSince1970: TimeInterval(unix))
        let f = DateFormatter()
        f.locale = Locale(identifier: "ko_KR")
        f.timeZone = seoul
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = seoul
        f.dateFormat = calendar.isDateInToday(date) ? "오늘 HH:mm" : "M. d. HH:mm"
        return f.string(from: date)
    }

    /// Subscription level: "청약률 47%" up to the total, "경쟁률 1.5 : 1" above it.
    static func subscriptionLevel(_ asset: Asset) -> String {
        let ratio = asset.subscriptionRatio
        if ratio > 1 { return String(format: "경쟁률 %.2f : 1", ratio) }
        return "청약률 \(Int((ratio * 100).rounded()))%"
    }

    /// CO2 in kilograms, shown in tonnes once it is large.
    static func co2(kg: Int) -> String {
        if kg >= 1_000 { return "\(grouped(Double(kg) / 1000, digits: 1)) t" }
        return "\(number(kg)) kg"
    }

    /// The emission factor behind the CO2 figure, in words.
    static func co2Factor(_ asset: Asset) -> String {
        switch asset.metricUnit {
        case 0: return "발전량 1kWh당 \(number(asset.co2Factor))g (전력 배출계수)"
        case 1: return "연료 1t 절감당 \(grouped(Double(asset.co2Factor) / 1_000_000, digits: 3))t (IMO 배출계수)"
        default: return "실적 1,000단위당 \(number(asset.co2Factor))g"
        }
    }

    static func stage(_ stage: AssetStage) -> String {
        switch stage {
        case .review: return "심사 대기"
        case .upcoming: return "청약 예정"
        case .offering: return "청약 중"
        case .closing: return "마감·배정 대기"
        case .operating: return "운용 중"
        case .cancelled: return "발행 취소"
        case .redeemed: return "상환 완료"
        }
    }

    /// Price per unit against the issue price: "+3.0%" (red) or "-2.0%" (blue).
    static func change(_ price: Int, from base: Int) -> String {
        guard base > 0 else { return "" }
        let ratio = Double(price - base) / Double(base)
        if abs(ratio) < 0.0005 { return "0.0%" }
        return (ratio > 0 ? "+" : "") + pct(ratio)
    }

    static func status(_ status: Int) -> String {
        ["검증 대기", "정산 대기", "확인 필요", "반려", "정산 완료"][safe: status] ?? ""
    }
}

extension Array {
    subscript(safe index: Int) -> Element? {
        indices.contains(index) ? self[index] : nil
    }
}
