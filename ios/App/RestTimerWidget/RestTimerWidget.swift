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
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 6) {
                Image(systemName: "dumbbell.fill").font(.caption).foregroundColor(accent)
                Text(attributes.title).font(.subheadline).foregroundColor(.secondary).lineLimit(1)
                Spacer()
                Text(attributes.workoutStartedAt, style: .timer)
                    .font(.subheadline).monospacedDigit().foregroundColor(.secondary)
                    .multilineTextAlignment(.trailing).frame(maxWidth: 70, alignment: .trailing)
            }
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
        .padding(14)
    }
}
