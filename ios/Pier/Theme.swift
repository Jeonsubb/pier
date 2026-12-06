import SwiftUI

enum Palette {
    static let deep = Color(red: 0.027, green: 0.071, blue: 0.118)
    static let sea = Color(red: 0.039, green: 0.176, blue: 0.259)
    static let teal = Color(red: 0.059, green: 0.318, blue: 0.376)
    static let indigo = Color(red: 0.086, green: 0.165, blue: 0.396)
    static let mint = Color(red: 0.455, green: 0.820, blue: 0.859)
    static let up = Color(red: 1.0, green: 0.541, blue: 0.478)
    static let warn = Color(red: 0.949, green: 0.698, blue: 0.314)
    static let bad = Color(red: 0.953, green: 0.447, blue: 0.447)
    static let good = Color(red: 0.459, green: 0.859, blue: 0.659)
    static let dim = Color.white.opacity(0.62)
    static let faint = Color.white.opacity(0.38)
    static let hairline = Color.white.opacity(0.12)
}

/// Night sea behind everything. Glass needs something to refract.
struct SeaBackground: View {
    var body: some View {
        MeshGradient(
            width: 3,
            height: 3,
            points: [
                [0, 0], [0.5, 0], [1, 0],
                [0, 0.45], [0.62, 0.38], [1, 0.5],
                [0, 1], [0.5, 1], [1, 1],
            ],
            colors: [
                Palette.deep, Palette.sea, Palette.indigo,
                Palette.sea, Palette.teal, Palette.sea,
                Palette.deep, Palette.sea, Palette.deep,
            ]
        )
        .ignoresSafeArea()
    }
}

extension View {
    /// A pane of glass holding one group of content.
    func glassCard(cornerRadius: CGFloat = 26, padding: CGFloat = 18) -> some View {
        self
            .padding(padding)
            .frame(maxWidth: .infinity, alignment: .leading)
            .glassEffect(.regular, in: .rect(cornerRadius: cornerRadius))
    }

    /// Screen scaffold: sea background, transparent scroll area.
    func seaScreen() -> some View {
        self
            .scrollContentBackground(.hidden)
            .background(SeaBackground())
    }
}

struct SectionTitle: View {
    var title: String
    var trailing: String? = nil

    var body: some View {
        HStack(alignment: .firstTextBaseline) {
            Text(title)
                .font(.title3.weight(.semibold))
            Spacer()
            if let trailing {
                Text(trailing)
                    .font(.footnote)
                    .foregroundStyle(Palette.dim)
            }
        }
        .padding(.top, 10)
        .padding(.horizontal, 4)
    }
}

struct Labeled: View {
    var label: String
    var value: String
    var valueColor: Color = .white

    var body: some View {
        VStack(alignment: .leading, spacing: 3) {
            Text(label)
                .font(.caption)
                .foregroundStyle(Palette.dim)
            Text(value)
                .font(.headline)
                .monospacedDigit()
                .foregroundStyle(valueColor)
                .contentTransition(.numericText())
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

struct FactRow: View {
    var label: String
    var value: String
    var valueColor: Color = .white

    var body: some View {
        HStack(alignment: .firstTextBaseline) {
            Text(label)
                .foregroundStyle(Palette.dim)
            Spacer(minLength: 12)
            Text(value)
                .monospacedDigit()
                .multilineTextAlignment(.trailing)
                .foregroundStyle(valueColor)
        }
        .font(.subheadline)
    }
}
