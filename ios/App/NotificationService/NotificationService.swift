import Intents
import UIKit
import UserNotifications

// Shows the sender's photo on a notification, the way chat apps do. iOS runs
// this before displaying any push marked mutable-content. api/_apns.js adds
//   "sender": { "id": "<users.id>", "name": "Priya Sharma", "photo": "https://…" }
// when a person is behind the notification. Anything that goes wrong shows the
// plain notification instead.
class NotificationService: UNNotificationServiceExtension {
    private var contentHandler: ((UNNotificationContent) -> Void)?
    private var plainContent: UNNotificationContent?
    private let lock = NSLock()

    override func didReceive(_ request: UNNotificationRequest,
                             withContentHandler contentHandler: @escaping (UNNotificationContent) -> Void) {
        self.contentHandler = contentHandler
        plainContent = request.content

        guard let sender = request.content.userInfo["sender"] as? [String: Any],
              let id = sender["id"] as? String,
              let name = sender["name"] as? String else {
            finish(request.content)
            return
        }

        loadPhoto(sender["photo"] as? String) { [weak self] photo in
            guard let self = self else { return }
            let image = photo ?? Self.initialsImage(for: name)
            self.show(request.content, from: id, image: image)
        }
    }

    // iOS is about to give up on us: show what we have.
    override func serviceExtensionTimeWillExpire() {
        if let plain = plainContent { finish(plain) }
    }

    // The content handler may only be called once.
    private func finish(_ content: UNNotificationContent) {
        lock.lock()
        let handler = contentHandler
        contentHandler = nil
        lock.unlock()
        handler?(content)
    }

    private func show(_ content: UNNotificationContent, from id: String, image: Data) {
        // The title the server wrote ("Priya Sharma", "Coach · Meal chat")
        // stays the bold line, so the person carries it as their display name.
        let person = INPerson(personHandle: INPersonHandle(value: id, type: .unknown),
                              nameComponents: nil,
                              displayName: content.title,
                              image: INImage(imageData: image),
                              contactIdentifier: nil,
                              customIdentifier: id)
        let intent = INSendMessageIntent(recipients: nil,
                                         outgoingMessageType: .outgoingMessageText,
                                         content: content.body,
                                         speakableGroupName: nil,
                                         conversationIdentifier: id,
                                         serviceName: nil,
                                         sender: person,
                                         attachments: nil)
        let interaction = INInteraction(intent: intent, response: nil)
        interaction.direction = .incoming
        interaction.donate { [weak self] _ in
            do {
                self?.finish(try content.updating(from: intent))
            } catch {
                self?.finish(content)
            }
        }
    }

    // nil when there is no link, no photo there (Gravatar answers 404) or the
    // download is too slow.
    private func loadPhoto(_ link: String?, done: @escaping (Data?) -> Void) {
        guard let link = link, let url = URL(string: link), url.scheme == "https" else {
            done(nil)
            return
        }
        let request = URLRequest(url: url, timeoutInterval: 8)
        URLSession.shared.dataTask(with: request) { data, response, _ in
            guard (response as? HTTPURLResponse)?.statusCode == 200,
                  let data = data, UIImage(data: data) != nil else {
                done(nil)
                return
            }
            done(data)
        }.resume()
    }

    // Same initials and colours as the in-app <Avatar> (src/utils/avatarUtil.js).
    private static func initialsImage(for name: String) -> Data {
        let palette: [UInt32] = [0x10b981, 0x3b82f6, 0xea4335, 0xf59e0b, 0x8b5cf6, 0xec4899, 0x14b8a6]
        var hash: UInt32 = 0
        for unit in name.utf16 { hash = hash &* 31 &+ UInt32(unit) }
        let rgb = palette[Int(hash % UInt32(palette.count))]
        let colour = UIColor(red: CGFloat((rgb >> 16) & 0xff) / 255,
                             green: CGFloat((rgb >> 8) & 0xff) / 255,
                             blue: CGFloat(rgb & 0xff) / 255,
                             alpha: 1)

        let parts = name.split(whereSeparator: { $0.isWhitespace })
        let initials: String
        if parts.count > 1, let first = parts.first?.first, let last = parts.last?.first {
            initials = String([first, last]).uppercased()
        } else {
            initials = String((parts.first ?? "?").prefix(2)).uppercased()
        }

        let size = CGSize(width: 192, height: 192)
        return UIGraphicsImageRenderer(size: size).pngData { context in
            colour.setFill()
            context.fill(CGRect(origin: .zero, size: size))
            let attributes: [NSAttributedString.Key: Any] = [
                .font: UIFont.boldSystemFont(ofSize: 76),
                .foregroundColor: UIColor.white,
            ]
            let textSize = initials.size(withAttributes: attributes)
            initials.draw(at: CGPoint(x: (size.width - textSize.width) / 2, y: (size.height - textSize.height) / 2),
                          withAttributes: attributes)
        }
    }
}
