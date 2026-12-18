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
        // The sets still to do, in order, from the exercise being worked. The
        // first one is what the card's reps / kg / Done buttons act on.
        // nil or empty = no buttons (timed or cardio next, or all done).
        var slots: [SetSlot]?
    }

    // "Workout", or "Live · Rahul" when a coach is logging for a client.
    var title: String
    var workoutStartedAt: Date
}

// One set still to do. setIndex is its place in the logger's sets array, so
// the logger can find it again; number / total are what the person sees.
struct SetSlot: Codable, Hashable {
    var exercise: String
    var setIndex: Int
    var number: Int
    var total: Int
    var reps: Int
    // nil = bodyweight (no kg box)
    var kg: Double?
}

func formatKg(_ kg: Double) -> String {
    kg.rounded() == kg ? String(Int(kg)) : String(format: "%.1f", kg)
}

// "Next: set 3 of 3 (40 kg x 12 reps)", same wording as the web logger's.
func slotDetail(_ slot: SetSlot) -> String {
    var bits: [String] = []
    if let kg = slot.kg, kg > 0 { bits.append("\(formatKg(kg)) kg") }
    bits.append("\(slot.reps) reps")
    return "Next: set \(slot.number) of \(slot.total) (\(bits.joined(separator: " x ")))"
}
