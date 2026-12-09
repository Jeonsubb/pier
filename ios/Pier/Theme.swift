import SwiftUI
import UIKit

extension UIColor {
    convenience init(hex: UInt32) {
        self.init(
            red: CGFloat((hex >> 16) & 0xFF) / 255,
            green: CGFloat((hex >> 8) & 0xFF) / 255,
            blue: CGFloat(hex & 0xFF) / 255,
            alpha: 1
        )
    }
}

extension Color {
    /// A color that follows the system appearance.
    init(light: UInt32, dark: UInt32) {
        self.init(uiColor: UIColor { traits in
            traits.userInterfaceStyle == .dark ? UIColor(hex: dark) : UIColor(hex: light)
        })
    }
}

/// Content sits on flat surfaces. Glass is kept for what floats above it:
/// the tab bar, toolbar buttons, the order bar, sheets and notices.
enum Palette {
    /// Screen background.
    static let canvas = Color(light: 0xF5F6FB, dark: 0x0C1130)
    /// Cards on the canvas.
    static let surface = Color(light: 0xFFFFFF, dark: 0x141A40)
    /// Tiles and fields inside a card.
    static let sunken = Color(light: 0xEEF1F8, dark: 0x1C2452)
    static let line = Color(light: 0xDDE2EE, dark: 0x283164)

    static let ink = Color(light: 0x161C3D, dark: 0xECEFFA)
    static let sub = Color(light: 0x4B5378, dark: 0xAEB5D8)
    static let dim = Color(light: 0x878EAB, dark: 0x7781AB)

    /// Brand colours from Busan's city identity: its blue for actions,
    /// light blue as a second tone, magenta as the one highlight.
    static let brand = Color(light: 0x1B4094, dark: 0x7EA6F5)
    static let brandSoft = Color(light: 0xE4EAF7, dark: 0x1F2B60)
    static let sky = Color(light: 0x3B86C9, dark: 0x63A8E6)
    static let accent = Color(light: 0xD12E7C, dark: 0xF0629F)
    static let violet = Color(light: 0x5B2083, dark: 0xA57BE0)

    /// Korean market convention: gains in red, losses in blue.
    static let up = Color(light: 0xE0314B, dark: 0xF46A7E)
    static let down = Color(light: 0x2F6FDE, dark: 0x6C9DF5)
    static let downSoft = Color(light: 0xE6EEFC, dark: 0x1A2A55)

    static let warn = Color(light: 0xDB8600, dark: 0xFFB84D)
    static let warnSoft = Color(light: 0xFFF2D9, dark: 0x3A2D12)
    static let bad = Color(light: 0xE5484D, dark: 0xFF6B6F)
    static let badSoft = Color(light: 0xFDE8E9, dark: 0x3A1A1C)
    static let good = Color(light: 0x0E8F63, dark: 0x4FCA9C)
    static let goodSoft = Color(light: 0xE1F5EC, dark: 0x12301F)
}

enum Typo {
    static func amount(_ size: CGFloat) -> Font { .system(size: size, weight: .bold) }
    static let title = Font.system(size: 20, weight: .bold)
    static let heading = Font.system(size: 17, weight: .semibold)
    static let body = Font.system(size: 16, weight: .medium)
    static let label = Font.system(size: 14, weight: .regular)
    static let caption = Font.system(size: 12.5, weight: .regular)
}

/// A flat card on the canvas.
struct Card<Content: View>: View {
    var padding: CGFloat = 20
    @ViewBuilder var content: () -> Content

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            content()
        }
        .padding(padding)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Palette.surface, in: .rect(cornerRadius: 24))
    }
}

/// Scroll area with the standard margins, on the canvas.
struct Screen<Content: View>: View {
    @EnvironmentObject private var store: Store
    var spacing: CGFloat = 12
    @ViewBuilder var content: () -> Content

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: spacing) {
                content()
            }
            .padding(.horizontal, 16)
            .padding(.top, 8)
            .padding(.bottom, 28)
        }
        .background(Palette.canvas)
        .refreshable { await store.refresh() }
    }
}

struct SectionHeader: View {
    var title: String
    var trailing: String? = nil
    var action: (() -> Void)? = nil

    var body: some View {
        HStack(alignment: .firstTextBaseline) {
            Text(title)
                .font(Typo.title)
                .foregroundStyle(Palette.ink)
            Spacer()
            if let trailing {
                if let action {
                    Button(action: action) {
                        HStack(spacing: 2) {
                            Text(trailing)
                            Image(systemName: "chevron.right").font(.system(size: 11, weight: .semibold))
                        }
                        .font(Typo.label)
                        .foregroundStyle(Palette.dim)
                    }
                    .buttonStyle(.plain)
                } else {
                    Text(trailing)
                        .font(Typo.label)
                        .foregroundStyle(Palette.dim)
                }
            }
        }
        .padding(.horizontal, 4)
        .padding(.top, 14)
        .padding(.bottom, 2)
    }
}

// MARK: Buttons

/// Full-width call to action.
struct FillButtonStyle: ButtonStyle {
    var color: Color = Palette.brand
    var foreground: Color = .white
    var height: CGFloat = 54

    func makeBody(configuration: Configuration) -> some View {
        Face(configuration: configuration, color: color, foreground: foreground, height: height)
    }

    private struct Face: View {
        @Environment(\.isEnabled) private var isEnabled
        let configuration: Configuration
        let color: Color
        let foreground: Color
        let height: CGFloat

        var body: some View {
            configuration.label
                .font(.system(size: 17, weight: .semibold))
                .foregroundStyle(foreground)
                .frame(maxWidth: .infinity, minHeight: height)
                .background(color.opacity(configuration.isPressed ? 0.82 : 1), in: .rect(cornerRadius: 16))
                .opacity(isEnabled ? 1 : 0.38)
        }
    }
}

/// Small capsule button inside a row or card.
struct PillButtonStyle: ButtonStyle {
    enum Kind { case brand, soft, danger }
    var kind: Kind = .soft

    func makeBody(configuration: Configuration) -> some View {
        Face(configuration: configuration, kind: kind)
    }

    private struct Face: View {
        @Environment(\.isEnabled) private var isEnabled
        let configuration: Configuration
        let kind: Kind

        private var background: Color {
            switch kind {
            case .brand: return Palette.brand
            case .soft: return Palette.sunken
            case .danger: return Palette.badSoft
            }
        }
        private var foreground: Color {
            switch kind {
            case .brand: return .white
            case .soft: return Palette.ink
            case .danger: return Palette.bad
            }
        }

        var body: some View {
            configuration.label
                .font(.system(size: 14, weight: .semibold))
                .foregroundStyle(foreground)
                .padding(.horizontal, 14)
                .frame(minHeight: 34)
                .background(background.opacity(configuration.isPressed ? 0.75 : 1), in: .capsule)
                .opacity(isEnabled ? 1 : 0.4)
        }
    }
}
