package app.bellmont.city;

import com.google.androidbrowserhelper.playbilling.digitalgoods.DigitalGoodsRequestHandler;
import com.google.androidbrowserhelper.trusted.DelegationService;

/** Lets the game's page talk to Google Play Billing (the Digital Goods API): it asks for the restores' prices and
 *  starts purchases through Google Play. Only works in the copy installed from Google Play (package bellmont.city). */
public class BillingService extends DelegationService {
    @Override
    public void onCreate() {
        super.onCreate();
        registerExtraCommandHandler(new DigitalGoodsRequestHandler(getApplicationContext()));
    }
}
