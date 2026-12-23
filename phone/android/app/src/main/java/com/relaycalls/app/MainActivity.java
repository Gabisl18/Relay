package com.relaycalls.app;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(RelayContacts.class); // It has to be known before the pages load.
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }
}
