import ActivityKit
import Capacitor

// Lock-screen / Dynamic Island rest timer. The web logger calls sync() when a
// rest starts or the exercise changes, and end() when the workout is over.
// The countdown is drawn by the widget extension (ios/App/RestTimerWidget), so
// it keeps ticking with the phone locked and the app suspended.
@objc(LiveActivityPlugin)
public class LiveActivityPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "LiveActivityPlugin"
    public let jsName = "LiveActivity"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "isAvailable", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "sync", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "end", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getActions", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "ackActions", returnType: CAPPluginReturnPromise)
    ]

    public override func load() {
        // A lock-screen button was pressed: tell the web logger if it is awake.
        NotificationCenter.default.addObserver(forName: .lockScreenSetAction, object: nil, queue: .main) { [weak self] _ in
            self?.notifyListeners("lockScreenAction", data: [:])
        }
    }

    // Presses the logger has not applied yet (it may have been asleep).
    @objc func getActions(_ call: CAPPluginCall) {
        call.resolve(["actions": LockScreenQueue.all()])
    }

    @objc func ackActions(_ call: CAPPluginCall) {
        LockScreenQueue.ack(upTo: call.getInt("upTo") ?? 0)
        call.resolve(["ok": true])
    }

    @objc func isAvailable(_ call: CAPPluginCall) {
        if #available(iOS 16.2, *) {
            call.resolve(["available": ActivityAuthorizationInfo().areActivitiesEnabled])
        } else {
            call.resolve(["available": false])
        }
    }

    @objc func sync(_ call: CAPPluginCall) {
        guard #available(iOS 16.2, *) else { call.resolve(["ok": false]); return }
        Task { await self.runSync(call) }
    }

    @objc func end(_ call: CAPPluginCall) {
        guard #available(iOS 16.2, *) else { call.resolve(["ok": true]); return }
        Task {
            for activity in Activity<RestTimerAttributes>.activities {
                await activity.end(nil, dismissalPolicy: .immediate)
            }
            LockScreenQueue.clear()
            call.resolve(["ok": true])
        }
    }

    @available(iOS 16.2, *)
    private func date(_ call: CAPPluginCall, _ key: String) -> Date? {
        guard let ms = call.getDouble(key) else { return nil }
        return Date(timeIntervalSince1970: ms / 1000)
    }

    // [{ exercise, setIndex, number, total, reps, kg? }] from the web logger.
    private func slots(_ call: CAPPluginCall) -> [SetSlot] {
        let list = (call.getArray("slots") ?? []).compactMap { $0 as? JSObject }
        return list.compactMap { o in
            guard let exercise = o["exercise"] as? String,
                  let setIndex = (o["setIndex"] as? NSNumber)?.intValue,
                  let reps = (o["reps"] as? NSNumber)?.intValue else { return nil }
            return SetSlot(
                exercise: exercise,
                setIndex: setIndex,
                number: (o["number"] as? NSNumber)?.intValue ?? 1,
                total: (o["total"] as? NSNumber)?.intValue ?? 1,
                reps: reps,
                kg: (o["kg"] as? NSNumber)?.doubleValue
            )
        }
    }

    @available(iOS 16.2, *)
    private func runSync(_ call: CAPPluginCall) async {
        guard ActivityAuthorizationInfo().areActivitiesEnabled else {
            call.resolve(["ok": false])
            return
        }
        let title = call.getString("title") ?? "Workout"
        let restEnd = date(call, "restEndsAt")
        let state = RestTimerAttributes.ContentState(
            exercise: call.getString("exercise") ?? "",
            detail: call.getString("detail") ?? "",
            restStartsAt: date(call, "restStartedAt") ?? Date(),
            restEndsAt: restEnd,
            slots: slots(call)
        )
        // After the rest ends the system marks the card stale, which the widget
        // shows as "Go" without the app having to wake up.
        let content = ActivityContent(state: state, staleDate: restEnd)

        let running = Activity<RestTimerAttributes>.activities
        if let existing = running.first(where: { $0.attributes.title == title }) {
            await existing.update(content)
            for other in running where other.id != existing.id {
                await other.end(nil, dismissalPolicy: .immediate)
            }
            call.resolve(["ok": true])
            return
        }
        for old in running { await old.end(nil, dismissalPolicy: .immediate) }
        do {
            let attributes = RestTimerAttributes(title: title, workoutStartedAt: date(call, "workoutStartedAt") ?? Date())
            _ = try Activity.request(attributes: attributes, content: content, pushType: nil)
            call.resolve(["ok": true])
        } catch {
            call.resolve(["ok": false, "error": error.localizedDescription])
        }
    }
}
