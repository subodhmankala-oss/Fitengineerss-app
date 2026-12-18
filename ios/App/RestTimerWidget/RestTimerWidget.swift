import ActivityKit
import SwiftUI
import WidgetKit

@main
struct FitengineersWidgets: WidgetBundle {
    var body: some Widget {
        RestTimerLiveActivity()
    }
}

private let accent = Color(red: 0.04, green: 0.52, blue: 1.0)

struct RestTimerLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: RestTimerAttributes.self) { context in
            LockScreenCard(attributes: context.attributes, state: context.state, isStale: context.isStale)
                .activityBackgroundTint(Color.black)
                .activitySystemActionForegroundColor(.white)
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    Image(systemName: "dumbbell.fill").foregroundColor(accent)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    Countdown(state: context.state, isStale: context.isStale, size: 22)
                }
                DynamicIslandExpandedRegion(.center) {
                    Text(context.state.exercise).font(.headline).lineLimit(1)
                }
                DynamicIslandExpandedRegion(.bottom) {
                    VStack(spacing: 6) {
                        Text(context.state.detail).font(.subheadline).foregroundColor(.secondary).lineLimit(1)
                        RestBar(state: context.state, isStale: context.isStale)
                    }
                }
            } compactLeading: {
                Image(systemName: "dumbbell.fill").foregroundColor(accent)
            } compactTrailing: {
                Countdown(state: context.state, isStale: context.isStale, size: 14)
                    .frame(maxWidth: 48)
            } minimal: {
                Image(systemName: "timer").foregroundColor(accent)
            }
        }
    }
}

private func isResting(_ state: RestTimerAttributes.ContentState, _ isStale: Bool) -> Bool {
    guard let end = state.restEndsAt else { return false }
    return !isStale && end > Date()
}

// Ticks on its own, so it needs no push or app wake-up while the phone is locked.
private struct Countdown: View {
    let state: RestTimerAttributes.ContentState
    let isStale: Bool
    let size: CGFloat

    var body: some View {
        if isResting(state, isStale), let end = state.restEndsAt {
            Text(timerInterval: Date()...end, countsDown: true)
                .font(.system(size: size, weight: .semibold, design: .rounded))
                .monospacedDigit()
                .multilineTextAlignment(.center)
        } else {
            Text("Go")
                .font(.system(size: size, weight: .bold, design: .rounded))
                .foregroundColor(.green)
        }
    }
}

private struct RestBar: View {
    let state: RestTimerAttributes.ContentState
    let isStale: Bool

    var body: some View {
        if isResting(state, isStale), let end = state.restEndsAt, state.restStartsAt < end {
            ProgressView(timerInterval: state.restStartsAt...end, countsDown: true, label: { EmptyView() }, currentValueLabel: { EmptyView() })
                .progressViewStyle(.linear)
                .tint(accent)
        } else {
            ProgressView(value: 1).progressViewStyle(.linear).tint(.green)
        }
    }
}

private struct LockScreenCard: View {
    let attributes: RestTimerAttributes
    let state: RestTimerAttributes.ContentState
    let isStale: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 6) {
                Image(systemName: "dumbbell.fill").font(.caption).foregroundColor(accent)
                Text(attributes.title).font(.subheadline).foregroundColor(.secondary).lineLimit(1)
                Spacer()
                Text(attributes.workoutStartedAt, style: .timer)
                    .font(.subheadline).monospacedDigit().foregroundColor(.secondary)
                    .multilineTextAlignment(.trailing).frame(maxWidth: 70, alignment: .trailing)
            }
            if #available(iOS 17.0, *), let slot = state.slots?.first {
                // Buttons need iOS 17; older phones get the plain card below.
                SetControls(state: state, slot: slot, isStale: isStale)
            } else {
                VStack(alignment: .leading, spacing: 2) {
                    Text(state.exercise).font(.headline).foregroundColor(.white).lineLimit(1)
                    Text(state.detail).font(.subheadline).foregroundColor(.secondary).lineLimit(1)
                }
                RestBar(state: state, isStale: isStale)
                HStack {
                    Spacer()
                    Countdown(state: state, isStale: isStale, size: 34).foregroundColor(.white)
                    Spacer()
                }
            }
        }
        // The lock-screen card is cut off past 160 pt; the buttons layout is ~148.
        .padding(.horizontal, 14)
        .padding(.vertical, 12)
    }
}

// Next set's name + countdown, the rest bar, then reps / kg / Done.
@available(iOS 17.0, *)
private struct SetControls: View {
    let state: RestTimerAttributes.ContentState
    let slot: SetSlot
    let isStale: Bool

    var body: some View {
        HStack(alignment: .center, spacing: 8) {
            VStack(alignment: .leading, spacing: 1) {
                Text(slot.exercise).font(.headline).foregroundColor(.white).lineLimit(1)
                Text("Set \(slot.number) of \(slot.total)").font(.subheadline).foregroundColor(.secondary).lineLimit(1)
            }
            Spacer(minLength: 4)
            Countdown(state: state, isStale: isStale, size: 28).foregroundColor(.white)
                .frame(maxWidth: 90, alignment: .trailing)
        }
        RestBar(state: state, isStale: isStale)
        HStack(spacing: 8) {
            StepPill(value: "\(slot.reps)", unit: "reps", field: "reps", step: 1)
            if let kg = slot.kg {
                StepPill(value: formatKg(kg), unit: "kg", field: "kg", step: 2.5)
            } else {
                Text("BW")
                    .font(.system(size: 15, weight: .semibold, design: .rounded))
                    .foregroundColor(.secondary)
                    .frame(height: 38)
                    .padding(.horizontal, 12)
                    .background(Color.white.opacity(0.08), in: Capsule())
            }
            Spacer(minLength: 0)
            Button(intent: DoneSetIntent()) {
                HStack(spacing: 4) {
                    Image(systemName: "checkmark").font(.system(size: 14, weight: .bold))
                    Text("Done").font(.system(size: 15, weight: .semibold))
                }
                .foregroundColor(.green)
                .frame(height: 38)
                .padding(.horizontal, 12)
                .background(Color.green.opacity(0.18), in: Capsule())
                .overlay(Capsule().stroke(Color.green.opacity(0.6), lineWidth: 1))
            }
            .buttonStyle(.plain)
        }
    }
}

// [-]  12 reps  [+]
@available(iOS 17.0, *)
private struct StepPill: View {
    let value: String
    let unit: String
    let field: String
    let step: Double

    var body: some View {
        HStack(spacing: 0) {
            Button(intent: StepSetIntent(field: field, delta: -step)) {
                Image(systemName: "minus").font(.system(size: 13, weight: .bold))
                    .frame(width: 30, height: 38).contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            VStack(spacing: -2) {
                Text(value).font(.system(size: 17, weight: .semibold, design: .rounded)).monospacedDigit()
                Text(unit).font(.system(size: 10)).foregroundColor(.secondary)
            }
            .frame(minWidth: 34)
            Button(intent: StepSetIntent(field: field, delta: step)) {
                Image(systemName: "plus").font(.system(size: 13, weight: .bold))
                    .frame(width: 30, height: 38).contentShape(Rectangle())
            }
            .buttonStyle(.plain)
        }
        .foregroundColor(.white)
        .background(Color.white.opacity(0.14), in: Capsule())
    }
}
