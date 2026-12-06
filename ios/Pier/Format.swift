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

    static func status(_ status: Int) -> String {
        ["검증 대기", "정산 대기", "확인 필요", "반려", "정산 완료"][safe: status] ?? ""
    }
}

extension Array {
    subscript(safe index: Int) -> Element? {
        indices.contains(index) ? self[index] : nil
    }
}
