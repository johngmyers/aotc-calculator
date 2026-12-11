import {useId} from "react";
import {type MessageKey, type TranslationVars, type Translator} from "./i18n.js";

export interface ErrorResultProps {
    messageKey: MessageKey;
    vars?: TranslationVars;
    t: Translator;
    hidden?: boolean;
    className?: string;
}

export function ErrorResult({
                                messageKey,
                                vars,
                                t,
                                hidden,
                                className,
                            }: ErrorResultProps) {
    const headingId = useId();
    const combinedClassName = ["error-result", className ?? ""].filter(Boolean).join(" ");

    return (
        <>
            <hr hidden={hidden}/>
            <section
                aria-labelledby={headingId}
                hidden={hidden}
                className={combinedClassName}
            >
                <h2 id={headingId}>
                    <center>{t("resultsSectionTitle")}</center>
                </h2>
                <div role="status" className="error-result__message">
                    <span aria-hidden="true">⚠</span> {t(messageKey, vars)}
                </div>
            </section>
        </>
    );
}
