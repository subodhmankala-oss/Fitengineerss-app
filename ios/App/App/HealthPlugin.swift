import Capacitor
import HealthKit

// Reads steps, active calories and heart rate from Apple Health. Read-only:
// nothing is ever written to Health. src/native/health.js is the JS side.
//
// Apple never says whether read access was refused, so a refusal looks the
// same as "no data". The JS side treats an empty answer that way.
@objc(HealthPlugin)
public class HealthPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "HealthPlugin"
    public let jsName = "Health"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "isAvailable", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "requestAccess", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "dailySteps", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "sessionStats", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "watchSeen", returnType: CAPPluginReturnPromise)
    ]

    private let store = HKHealthStore()
    private var steps: HKQuantityType { HKQuantityType.quantityType(forIdentifier: .stepCount)! }
    private var energy: HKQuantityType { HKQuantityType.quantityType(forIdentifier: .activeEnergyBurned)! }
    private var heart: HKQuantityType { HKQuantityType.quantityType(forIdentifier: .heartRate)! }
    private let bpm = HKUnit.count().unitDivided(by: HKUnit.minute())

    @objc func isAvailable(_ call: CAPPluginCall) {
        call.resolve(["available": HKHealthStore.isHealthDataAvailable()])
    }

    // Shows Apple's own permission sheet the first time; later calls return at once.
    @objc func requestAccess(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable() else { call.resolve(["asked": false]); return }
        store.requestAuthorization(toShare: [], read: [steps, energy, heart]) { ok, _ in
            call.resolve(["asked": ok])
        }
    }

    // One total per day for the last `days` days, today included. Uses
    // Health's own sum, which already avoids counting the phone and the
    // watch twice for the same steps.
    @objc func dailySteps(_ call: CAPPluginCall) {
        let days = max(1, min(call.getInt("days") ?? 7, 60))
        let cal = Calendar.current
        let today = cal.startOfDay(for: Date())
        guard let start = cal.date(byAdding: .day, value: -(days - 1), to: today) else { call.resolve(["days": []]); return }
        let query = HKStatisticsCollectionQuery(
            quantityType: steps,
            quantitySamplePredicate: HKQuery.predicateForSamples(withStart: start, end: nil, options: .strictStartDate),
            options: .cumulativeSum,
            anchorDate: start,
            intervalComponents: DateComponents(day: 1)
        )
        query.initialResultsHandler = { _, result, _ in
            let fmt = DateFormatter()
            fmt.calendar = cal
            fmt.dateFormat = "yyyy-MM-dd"
            var out: [[String: Any]] = []
            result?.enumerateStatistics(from: start, to: Date()) { stat, _ in
                let n = stat.sumQuantity()?.doubleValue(for: HKUnit.count()) ?? 0
                out.append(["day": fmt.string(from: stat.startDate), "steps": Int(n.rounded())])
            }
            call.resolve(["days": out])
        }
        store.execute(query)
    }

    // Calories and heart rate between a workout's start and end (ms since 1970).
    @objc func sessionStats(_ call: CAPPluginCall) {
        guard let s = call.getDouble("start"), let e = call.getDouble("end"), e > s else {
            call.reject("start and end are needed."); return
        }
        let from = Date(timeIntervalSince1970: s / 1000)
        let to = Date(timeIntervalSince1970: e / 1000)
        let window = HKQuery.predicateForSamples(withStart: from, end: to, options: [])
        let group = DispatchGroup()
        var kcal: Double = 0
        var hr: [HKQuantitySample] = []

        group.enter()
        let eq = HKStatisticsQuery(quantityType: energy, quantitySamplePredicate: window, options: .cumulativeSum) { _, stat, _ in
            kcal = stat?.sumQuantity()?.doubleValue(for: HKUnit.kilocalorie()) ?? 0
            group.leave()
        }
        store.execute(eq)

        group.enter()
        let hq = HKSampleQuery(sampleType: heart, predicate: window, limit: HKObjectQueryNoLimit,
                               sortDescriptors: [NSSortDescriptor(key: HKSampleSortIdentifierStartDate, ascending: true)]) { _, found, _ in
            hr = (found as? [HKQuantitySample]) ?? []
            group.leave()
        }
        store.execute(hq)

        group.notify(queue: .main) {
            let values = hr.map { $0.quantity.doubleValue(for: self.bpm) }
            let avg = values.isEmpty ? 0 : values.reduce(0, +) / Double(values.count)
            // Heart-rate points are kept so a later screen can place them against each set.
            let samples = hr.prefix(2000).map { [Int($0.startDate.timeIntervalSince1970 * 1000), Int($0.quantity.doubleValue(for: self.bpm).rounded())] }
            call.resolve([
                "kcal": Int(kcal.rounded()),
                "avgHr": Int(avg.rounded()),
                "maxHr": Int((values.max() ?? 0).rounded()),
                "hrCount": values.count,
                "samples": samples
            ])
        }
    }

    // True when heart rate was written to Health in the last 14 days, which
    // means a watch or band is on this person's wrist and syncing.
    @objc func watchSeen(_ call: CAPPluginCall) {
        let from = Calendar.current.date(byAdding: .day, value: -14, to: Date())
        let predicate = HKQuery.predicateForSamples(withStart: from, end: nil, options: [])
        let q = HKSampleQuery(sampleType: heart, predicate: predicate, limit: 1, sortDescriptors: nil) { _, found, _ in
            call.resolve(["seen": !(found ?? []).isEmpty])
        }
        store.execute(q)
    }
}
