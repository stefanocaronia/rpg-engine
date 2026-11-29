// Playing from a phone, a tablet or another computer on the home network (T-317, D-597), in Settings: the computer turns the way in on, which every game
// then opens by itself until it is turned off, shows the code a device scans once and the address it opens, lists the devices paired and forgets them; a
// paired device's own page only says that it is the phone's, and to keep the page among its bookmarks.
import { useEffect, useRef, useState } from "preact/hooks";
import { changePhone, forgetPhones, type PhoneNow, readPhone } from "../api.ts";
import { Confirm } from "../parts/confirm.tsx";
import { Icon } from "../parts/icons.tsx";
import { realTimeLabel } from "../parts/labels.ts";
import { Segmented } from "../parts/segmented.tsx";
import { t } from "../text.ts";
import { Command } from "./command.tsx";

/** The way in for the phone as this page knows it, read again as the player comes back to the window; what went wrong at the last change. */
export interface PhoneState
{
    now?: PhoneNow;
    problem?: string;
    /** The value chosen, shown while the change is on its way. */
    picked?: "on" | "off";
    read(): void;
    turn(open: boolean): void;
    forget(): void;
}

// How often the computer's page looks again while the way in is open: a device paired shows in the list, and the code it used gives way to a new one.
const lookEvery = 5000;

/** Reads the way in for the phone, and again as the player comes back to the window, as after connecting this computer to the Wi-Fi, and while it is open. */
export function usePhone(): PhoneState
{
    const [now, setNow] = useState<PhoneNow>();
    const [problem, setProblem] = useState<string>();
    const [picked, setPicked] = useState<"on" | "off">();

    const read = (): void => {
        void readPhone().then((read) => read !== undefined && setNow(read));
    };

    useEffect(() => {
        read();
        window.addEventListener("focus", read);
        return () => window.removeEventListener("focus", read);
    }, []);

    const looking = now?.open === true && !now.phone;

    useEffect(() => {
        if (!looking) {
            return undefined;
        }

        const timer = setInterval(read, lookEvery);
        return () => clearInterval(timer);
    }, [looking]);

    const change = (asked: ReturnType<typeof forgetPhones>): void => {
        setProblem(undefined);
        void asked.then((changed) => {
            setPicked(undefined);

            if ("shown" in changed) {
                setNow(changed.shown);
            } else {
                setProblem(changed.problem);
            }
        });
    };

    const turn = (open: boolean): void => {
        setPicked(open ? "on" : "off");
        change(changePhone(open));
    };

    return {
        ...(now === undefined ? {} : { now }),
        ...(problem === undefined ? {} : { problem }),
        ...(picked === undefined ? {} : { picked }),
        read,
        turn,
        forget: () => change(forgetPhones()),
    };
}

/**
 * The card's rows: on a paired device, that it is the phone's and to keep the page; on a computer on no home network, what to do and Check again; else the
 * switch, and while it is open the code to scan beside the steps, the address to copy and what to know; then the devices paired.
 */
export function PhoneSetting({ phone }: { phone: PhoneState; })
{
    const now = phone.now;

    if (now === undefined) {
        return null;
    }

    if (now.phone) {
        return (
            <div class="phone-here">
                <p>{t("You're playing from your phone.")}</p>
                <p class="setting-about">{t("Save this page among your bookmarks: it opens the game again with no code to scan.")}</p>
            </div>
        );
    }

    const id = "page-phone";
    const value = phone.picked ?? (now.open ? "on" : "off");
    const devices = now.devices ?? [];
    return (
        <div class="setting">
            <div class="setting-what">
                <span class="setting-name" id={id}>{t("Phone access")}</span>
                <span class="setting-about" id={`${id}-about`}>{t("lets a phone on this computer's Wi-Fi play this game, once it scans a code")}</span>
            </div>
            {now.offline !== true && (
                <Segmented
                    label={id}
                    described={`${id}-about`}
                    options={[{ value: "off", label: t("Off") }, { value: "on", label: t("On") }]}
                    value={value}
                    onPick={(picked) => phone.turn(picked === "on")}
                />
            )}
            {now.open && now.link !== undefined && <Pairing now={now} link={now.link} />}
            {(now.open || devices.length > 0) && <Devices devices={devices} address={now.address} onForget={phone.forget} />}
            <div class="setting-after">
                {now.offline === true && <Offline onLook={phone.read} />}
                <p class="setting-said problem" role="status">{phone.problem}</p>
            </div>
        </div>
    );
}

/** No home network: what to do, and a quiet button that looks again. */
function Offline({ onLook }: { onLook(): void; })
{
    return (
        <div class="setting-note fix phone-offline">
            <Icon name="offline" />
            <div class="setting-note-text">
                <p>{t("This computer is on no home network: connect it to the same Wi-Fi as the phone.")}</p>
                <p>
                    <button type="button" class="button quiet" onClick={onLook}>
                        <Icon name="update" />
                        {t("Check again")}
                    </button>
                </p>
            </div>
        </div>
    );
}

/** The way in open: the code beside the steps, the address under them to copy, then what to know. */
function Pairing({ now, link }: { now: PhoneNow; link: string; })
{
    // A new code once one is used or its time is up: the picture is asked again with it.
    const version = new URL(link).searchParams.get("code") ?? "";
    const windows = navigator.userAgent.includes("Windows");
    return (
        <div class="phone-pair">
            <img class="phone-code" src={`/api/phone/code?v=${encodeURIComponent(version)}`} alt={t("The code to scan with the phone")} width={176} height={176} />
            <div class="phone-steps">
                <ol>
                    <li>{t("Connect the phone to the same Wi-Fi as this computer.")}</li>
                    <li>{t("Scan the code with its camera, or type this address in its browser:")}</li>
                </ol>
                <Command text={link} name={t("Copy the address")} />
                <div class="setting-note phone-notes">
                    <Icon name="info" />
                    <div class="setting-note-text">
                        {now.moved === true && <p class="phone-moved">{t("The usual port was taken: this time the game is at another address, which a bookmark does not open.")}</p>}
                        {windows && <p>{t("If Windows asks, allow Node.js on private networks.")}</p>}
                        <p>{t("Only on a network you trust, as your home's: it opens by itself at every game until you turn it off.")}</p>
                    </div>
                </div>
            </div>
        </div>
    );
}

/** The devices paired, each by its browser's name and when it was paired, the address they open, and what forgets them all, asked first. */
function Devices({ devices, address, onForget }: { devices: NonNullable<PhoneNow["devices"]>; address: string | undefined; onForget(): void; })
{
    const [asking, setAsking] = useState(false);
    const button = useRef<HTMLButtonElement>(null);
    const title = useRef<HTMLHeadingElement>(null);

    // The dialog goes with its question, and once it is gone the focus goes back to what opened it, or to the list's title where nothing is left to forget.
    const answered = (forget: boolean): void => {
        setAsking(false);

        if (forget) {
            onForget();
        }

        requestAnimationFrame(() => (forget ? title.current : button.current)?.focus());
    };

    return (
        <section class="phone-devices" aria-labelledby="phone-devices-title">
            <h4 class="eyebrow" id="phone-devices-title" ref={title} tabIndex={-1}>{t("Paired devices")}</h4>
            {devices.length === 0 ? <p class="setting-about">{t("No device is paired yet.")}</p> : (
                <ul>
                    {devices.map((device, index) => (
                        <li key={index}>
                            <Icon name="phone" />
                            <span class="phone-device-name" dir="auto">{device.name === "" ? t("A device") : device.name}</span>
                            <span class="phone-device-when">{t("Paired {date}", { date: realTimeLabel(device.paired)?.short ?? "" })}</span>
                        </li>
                    ))}
                </ul>
            )}
            {address !== undefined && devices.length > 0 && (
                <p class="setting-about">
                    {t("A paired device opens the game at {address}: it can keep it among its bookmarks.", { address })}
                </p>
            )}
            {devices.length > 0 && (
                <p>
                    <button type="button" class="button quiet" ref={button} onClick={() => setAsking(true)}>{t("Forget the devices")}</button>
                </p>
            )}
            {asking && (
                <Confirm title={t("Forget the paired devices?")} onClose={() => answered(false)}>
                    <p>{t("Each will have to scan the code again to play.")}</p>
                    <div class="confirm-buttons">
                        <button type="button" class="button" autoFocus onClick={() => answered(false)}>{t("Cancel")}</button>
                        <button type="button" class="button danger final" onClick={() => answered(true)}>{t("Forget")}</button>
                    </div>
                </Confirm>
            )}
        </section>
    );
}
