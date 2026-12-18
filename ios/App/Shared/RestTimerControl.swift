import ActivityKit
import AppIntents
import Foundation

extension Notification.Name {
    // Posted (in the app's process) after a lock-screen button press.
    static let lockScreenSetAction = Notification.Name("lockScreenSetAction")
}

// Lock-screen presses waiting for the web logger. The intent runs in the app's
// process even while the web view is asleep, so it changes the card right away
// and leaves the press here; the logger applies it when it wakes and then acks.
enum LockScreenQueue {
    private static let key = "lockScreen.actions"
    private static let seqKey = "lockScreen.seq"

    static func all() -> [[String: Any]] {
        guard let data = UserDefaults.standard.data(forKey: key),
              let list = try? JSONSerialization.jsonObject(with: data) as? [[String: Any]] else { return [] }
        return list
    }

    private static func save(_ list: [[String: Any]]) {
        let data = try? JSONSerialization.data(withJSONObject: list)
        UserDefaults.standard.set(data, forKey: key)
    }

    static func push(_ action: [String: Any]) {
        let d = UserDefaults.standard
        let id = d.integer(forKey: seqKey) + 1
        d.set(id, forKey: seqKey)
        var entry = action
        entry["id"] = id
        entry["at"] = Date().timeIntervalSince1970 * 1000
        var list = all()
        list.append(entry)
        save(Array(list.suffix(200)))
    }

    static func ack(upTo id: Int) {
        save(all().filter { ($0["id"] as? Int ?? 0) > id })
    }

    static func clear() { save([]) }
}

// Same 60 s the in-app Start Rest uses.
private let restSeconds: TimeInterval = 60

@available(iOS 16.2, *)
enum LockScreenSets {
    // reps +/- 1, kg +/- 2.5 on the set the card shows.
    static func step(field: String, delta: Double) async {
        for activity in Activity<RestTimerAttributes>.activities {
            var state = activity.content.state
            guard var slots = state.slots, var slot = slots.first else { continue }
            if field == "kg" {
                guard let kg = slot.kg else { continue }
                slot.kg = min(500, max(0, kg + delta))
            } else {
                slot.reps = min(999, max(1, slot.reps + Int(delta)))
            }
            slots[0] = slot
            state.slots = slots
            if !isResting(state) { state.detail = slotDetail(slot) }
            await activity.update(ActivityContent(state: state, staleDate: state.restEndsAt))
            LockScreenQueue.push(payload("edit", slot))
        }
        NotificationCenter.default.post(name: .lockScreenSetAction, object: nil)
    }

    // Ticks the set with the numbers shown and starts the rest, then the card
    // moves on to the next set.
    static func done() async {
        for activity in Activity<RestTimerAttributes>.activities {
            var state = activity.content.state
            guard var slots = state.slots, !slots.isEmpty else { continue }
            let slot = slots.removeFirst()
            let now = Date()
            let end = now.addingTimeInterval(restSeconds)
            state.slots = slots
            state.restStartsAt = now
            state.restEndsAt = end
            if let next = slots.first {
                state.exercise = next.exercise
                state.detail = slotDetail(next)
            } else {
                state.detail = "All sets done"
            }
            await activity.update(ActivityContent(state: state, staleDate: end))
            var entry = payload("done", slot)
            entry["restEndsAt"] = end.timeIntervalSince1970 * 1000
            LockScreenQueue.push(entry)
        }
        NotificationCenter.default.post(name: .lockScreenSetAction, object: nil)
    }

    private static func isResting(_ state: RestTimerAttributes.ContentState) -> Bool {
        guard let end = state.restEndsAt else { return false }
        return end > Date()
    }

    private static func payload(_ type: String, _ slot: SetSlot) -> [String: Any] {
        var p: [String: Any] = [
            "type": type,
            "exercise": slot.exercise,
            "setIndex": slot.setIndex,
            "reps": slot.reps
        ]
        if let kg = slot.kg { p["kg"] = kg }
        return p
    }
}

// The card's buttons. LiveActivityIntent runs in the app's process (waking it
// in the background if needed), never opening the app over the lock screen.
@available(iOS 17.0, *)
struct StepSetIntent: LiveActivityIntent {
    static let title: LocalizedStringResource = "Change reps or kg"
    static let openAppWhenRun: Bool = false

    @Parameter(title: "Field") var field: String
    @Parameter(title: "Change") var delta: Double

    init() {}
    init(field: String, delta: Double) {
        self.field = field
        self.delta = delta
    }

    func perform() async throws -> some IntentResult {
        await LockScreenSets.step(field: field, delta: delta)
        return .result()
    }
}

@available(iOS 17.0, *)
struct DoneSetIntent: LiveActivityIntent {
    static let title: LocalizedStringResource = "Set done"
    static let openAppWhenRun: Bool = false

    init() {}

    func perform() async throws -> some IntentResult {
        await LockScreenSets.done()
        return .result()
    }
}
