import { Box, Tooltip } from "@mui/material";
import { Field, Form, Formik } from "formik";
import * as Yup from "yup";
import Link from "next/link";
import { useTranslation } from "next-i18next";
import TextInput from "../../Common/TextInput";
import { PlayerTitle } from "../../../lib/constants";
import Markdown from "../../Common/Markdown";
import GdprModal from "../../GdprModal";
import SurmaButton from "../../Common/SurmaButton";
import { QuestionMarkOutlined } from "@mui/icons-material";

const BottomText = () => {
  const { t } = useTranslation("common");
  return (
    <Box sx={{ my: 3, wordWrap: "break-word" }}>
      <div>
        {t("playerForm.agreedTo")}{" "}
        <Link
          href={"https://salamurhaajat.net/mika-salamurhapeli/turnaussaannot"}
          passHref
        >
          {t("playerForm.tournamentRulesLink")}
        </Link>{" "}
        {t("playerForm.and")}{" "}
        <GdprModal text={t("playerForm.privacyPolicyLink")} />.
      </div>
    </Box>
  );
};

const PlayerDetailsForm = ({
  dates,
  handleSubmit,
  isLoading
}: {
  dates: string[];
  handleSubmit: (values: any) => Promise<void>;
  isLoading: boolean;
}) => {
  const { t } = useTranslation("common");

  const calendarInitials = dates.map((date) => ({
    [`calendar-${date}`]: ""
  }));
  const initialFields = {
    alias: "",
    title: "",
    address: "",
    learningInstitution: "",
    eyeColor: "",
    hair: "",
    height: "",
    other: "",
    safetyNotes: ""
  };

  return (
    <Formik
      enableReinitialize={true}
      initialValues={Object.assign(initialFields, ...calendarInitials)}
      validationSchema={Yup.object({
        alias: Yup.string().required(t("playerForm.required")),
        address: Yup.string().required(t("playerForm.required")),
        learningInstitution: Yup.string().required(t("playerForm.required"))
      })}
      onSubmit={(values) => {
        handleSubmit(values);
      }}
    >
      <Form>
        <TextInput
          label={t("playerForm.alias")}
          id="alias"
          name="alias"
          type="text"
        />
        <TextInput
          label={t("playerForm.address")}
          id="address"
          name="address"
          autoComplete="home"
          type="text"
        />
        <TextInput
          label={t("playerForm.learningInstitution")}
          id="learningInstitution"
          name="learningInstitution"
          type="text"
        />
        <Box sx={{ my: 1 }}>
          <div style={{ display: "flex", alignItems: "center" }}>
            <label htmlFor="title">{t("playerForm.professionalTitle")}</label>
            <Tooltip title={t("playerForm.professionalTitleInfo")}>
              <QuestionMarkOutlined />
            </Tooltip>
          </div>
          <Field
            name="title"
            id="title"
            as="select"
            style={{ margin: "8px 0" }}
          >
            <option value="">{t("playerForm.noTitle")}</option>
            <option value={PlayerTitle.KK}>{PlayerTitle.KK}</option>
            <option value={PlayerTitle.MM}>{PlayerTitle.MM}</option>
            <option value={PlayerTitle.LL}>{PlayerTitle.LL}</option>
            <option value={PlayerTitle.TT}>{PlayerTitle.TT}</option>
          </Field>
        </Box>
        <TextInput
          label={t("playerForm.eyeColor")}
          id="eyeColor"
          name="eyeColor"
          type="text"
        />
        <TextInput
          label={t("playerForm.hair")}
          id="hair"
          name="hair"
          type="text"
        />
        <TextInput
          label={t("playerForm.height")}
          id="height"
          name="height"
          type="text"
        />
        <TextInput
          label={t("playerForm.safetyNotes")}
          name="safetyNotes"
          type="text"
          textArea
        />
        <TextInput
          label={t("playerForm.otherInfo")}
          id="other"
          name="other"
          type="text"
          textArea
        />

        <h3>{t("playerForm.calendarTitle")}</h3>
        <Box sx={{ mb: 2 }}>
          <Markdown>{t("playerForm.calendarMarkdown")}</Markdown>
        </Box>
        {dates.map((date: string) => (
          <div key={date}>
            <label htmlFor={`calendar-${date}`}>
              {`${new Date(date).getDate()}.${
                new Date(date).getMonth() + 1
              }.${new Date(date).getFullYear()}`}
            </label>
            <Field
              name={`calendar-${date}`}
              id={`calendar-${date}`}
              as="textarea"
            />
          </div>
        ))}

        <BottomText />
        <SurmaButton loading={isLoading} type="submit">
          {t("playerForm.registerButton")}
        </SurmaButton>
      </Form>
    </Formik>
  );
};

export default PlayerDetailsForm;
