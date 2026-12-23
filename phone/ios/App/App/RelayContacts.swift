import Capacitor
import Contacts
import ContactsUI

/// Finds one person for lib/contacts.ts. It never hands over the whole list, and it can't change a contact.
@objc(RelayContacts)
public class RelayContacts: CAPPlugin, CAPBridgedPlugin, CNContactPickerDelegate {
    public let identifier = "RelayContacts"
    public let jsName = "RelayContacts"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "checkPermissions", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "requestPermissions", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "find", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "pick", returnType: CAPPluginReturnPromise)
    ]
    private let most = 20
    private var picking: CAPPluginCall?

    @objc override public func checkPermissions(_ call: CAPPluginCall) {
        switch CNContactStore.authorizationStatus(for: .contacts) {
        case .notDetermined: call.resolve(["contacts": "prompt"])
        case .denied, .restricted: call.resolve(["contacts": "denied"])
        default: call.resolve(["contacts": "granted"]) // Also when the user shares only some contacts.
        }
    }

    @objc override public func requestPermissions(_ call: CAPPluginCall) {
        CNContactStore().requestAccess(for: .contacts) { [weak self] _, _ in self?.checkPermissions(call) }
    }

    @objc func find(_ call: CAPPluginCall) {
        let name = (call.getString("name") ?? "").trimmingCharacters(in: .whitespaces)
        guard !name.isEmpty else { return call.reject("Relay needs a name.") }
        DispatchQueue.global(qos: .userInitiated).async {
            do {
                let keys: [CNKeyDescriptor] = [CNContactFormatter.descriptorForRequiredKeys(for: .fullName), CNContactOrganizationNameKey as CNKeyDescriptor, CNContactPhoneNumbersKey as CNKeyDescriptor]
                let found = try CNContactStore().unifiedContacts(matching: CNContact.predicateForContacts(matchingName: name), keysToFetch: keys)
                let people = found.flatMap { contact in contact.phoneNumbers.map { self.person(contact, $0) } }
                call.resolve(["people": Array(people.prefix(self.most))])
            } catch {
                call.reject("Couldn't look in the contacts.")
            }
        }
    }

    /// Opens the phone's own list. It runs outside the app, so it needs no permission, and Relay gets only what the user picks.
    @objc func pick(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard self.picking == nil, let page = self.bridge?.viewController else { return call.resolve() }
            self.picking = call
            let list = CNContactPickerViewController()
            list.delegate = self
            list.displayedPropertyKeys = [CNContactPhoneNumbersKey]
            list.predicateForEnablingContact = NSPredicate(format: "phoneNumbers.@count > 0")
            list.predicateForSelectionOfContact = NSPredicate(format: "phoneNumbers.@count == 1")
            page.present(list, animated: true)
        }
    }

    public func contactPicker(_ picker: CNContactPickerViewController, didSelect contact: CNContact) {
        finish(contact, contact.phoneNumbers.first)
    }

    public func contactPicker(_ picker: CNContactPickerViewController, didSelect contactProperty: CNContactProperty) {
        finish(contactProperty.contact, contactProperty.contact.phoneNumbers.first { $0.identifier == contactProperty.identifier })
    }

    public func contactPickerDidCancel(_ picker: CNContactPickerViewController) {
        finish(nil, nil)
    }

    private func finish(_ contact: CNContact?, _ number: CNLabeledValue<CNPhoneNumber>?) {
        if let contact, let number { picking?.resolve(["person": person(contact, number)]) } else { picking?.resolve() }
        picking = nil
    }

    private func person(_ contact: CNContact, _ number: CNLabeledValue<CNPhoneNumber>) -> JSObject {
        let name = CNContactFormatter.string(from: contact, style: .fullName) ?? contact.organizationName
        let label = number.label.map { CNLabeledValue<CNPhoneNumber>.localizedString(forLabel: $0) } ?? ""
        return ["name": name, "number": number.value.stringValue, "label": label]
    }
}

/// Capacitor finds the add-ons from npm by itself. This one is part of the app, so it's added here.
class RelayViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(RelayContacts())
    }
}
