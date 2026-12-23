package com.relaycalls.app;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.ContactsContract.CommonDataKinds.Phone;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;

/** Finds one person for lib/contacts.ts. It never hands over the whole list, and it can't change a contact. */
@CapacitorPlugin(name = "RelayContacts", permissions = @Permission(alias = "contacts", strings = { Manifest.permission.READ_CONTACTS }))
public class RelayContacts extends Plugin {

    private static final int MOST = 20;
    private static final String[] COLUMNS = { Phone.DISPLAY_NAME, Phone.NUMBER, Phone.TYPE, Phone.LABEL };

    @PluginMethod
    public void find(PluginCall call) {
        String name = call.getString("name", "").trim();
        if (name.isEmpty() || getPermissionState("contacts") != PermissionState.GRANTED) {
            call.reject("Relay may not look in the contacts.");
            return;
        }
        execute(() -> {
            try {
                call.resolve(new JSObject().put("people", read(Uri.withAppendedPath(Phone.CONTENT_FILTER_URI, Uri.encode(name)))));
            } catch (Exception problem) {
                call.reject("Couldn't look in the contacts.", problem);
            }
        });
    }

    /** Opens the phone's own list. The user picks one number, and Android lets Relay read only that one. */
    @PluginMethod
    public void pick(PluginCall call) {
        startActivityForResult(call, new Intent(Intent.ACTION_PICK, Phone.CONTENT_URI), "picked");
    }

    @ActivityCallback
    private void picked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent data = result.getData();
        if (result.getResultCode() != Activity.RESULT_OK || data == null || data.getData() == null) {
            call.resolve();
            return;
        }
        try {
            JSArray people = read(data.getData());
            call.resolve(people.length() == 0 ? new JSObject() : new JSObject().put("person", people.get(0)));
        } catch (Exception problem) {
            call.reject("Couldn't read that contact.", problem);
        }
    }

    private JSArray read(Uri where) {
        JSArray people = new JSArray();
        try (Cursor row = getContext().getContentResolver().query(where, COLUMNS, null, null, null)) {
            while (row != null && people.length() < MOST && row.moveToNext()) {
                CharSequence label = Phone.getTypeLabel(getContext().getResources(), row.getInt(2), row.getString(3));
                people.put(new JSObject().put("name", row.getString(0)).put("number", row.getString(1)).put("label", label.toString().toLowerCase()));
            }
        }
        return people;
    }
}
