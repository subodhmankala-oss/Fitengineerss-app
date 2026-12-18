import ActivityKit
import Foundation

// What the lock-screen rest-timer card shows. Compiled into both the app
// (LiveActivityPlugin starts and updates it) and the widget extension (draws it).
@available(iOS 16.2, *)
struct RestTimerAttributes: ActivityAttributes {
    public struct ContentState: Codable, Hashable {
        var exercise: String
        // e.g. "Next: set 2 of 3 (10 kg x 5-10 reps)"
        var detail: String
        // The rest runs restStartsAt...restEndsAt. nil restEndsAt = not resting.
        var restStartsAt: Date
        var restEndsAt: Date?
    }

    // "Workout", or "Live · Rahul" when a coach is logging for a client.
    var title: String
    var workoutStartedAt: Date
}
