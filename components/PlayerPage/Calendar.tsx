import { Dispatch, JSX, useContext, useEffect, useState } from "react";
import { getCurrentWeek, getTournamentDates, splitCalendar } from "../utils";
import { Formik, Form, Field } from "formik";
import Markdown from "../Common/Markdown";
import { Tournament } from "@prisma/client";
import { useTranslation } from "next-i18next";
import { UserContext } from "../UserProvider";
import SurmaButton from "../Common/SurmaButton";
import { Accordion, AccordionSummary, AccordionDetails } from "@mui/material";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";

export const Calendar = ({
  tournament,
  showEditButton,
  setUser
}: {
  tournament: Tournament;
  showEditButton: boolean;
  setUser: Dispatch<any>;
}): JSX.Element => {
  const { t } = useTranslation("common");
  const user = useContext(UserContext);
  const [weekNumber, setSlideNumber] = useState(0);
  const [weeks, setWeeks] = useState([]);
  const [isUpdated, setIsUpdated] = useState(true);
  const [isLoading, setIsLoading] = useState(false);
  const [expandedDates, setExpandedDates] = useState<Set<string>>(new Set());

  const storageKey = `calendar-expanded-${user.id}`;

  const calendar = user.player.calendar as any;

  const dates: string[] = getTournamentDates(
    new Date(tournament.startTime),
    new Date(tournament.endTime)
  );

  useEffect(() => {
    if (calendar) {
      const weeks = splitCalendar(calendar);
      setWeeks(weeks);
      const currentWeek = getCurrentWeek(dates);
      if (currentWeek <= weeks.length - 1) {
        setSlideNumber(currentWeek);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [calendar]);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const stored = localStorage.getItem(storageKey);
      if (stored) {
        setExpandedDates(new Set(JSON.parse(stored)));
      } else {
        setExpandedDates(new Set(dates));
      }
    }
  }, [user.id]);

  useEffect(() => {
    if (typeof window !== "undefined") {
      localStorage.setItem(
        storageKey,
        JSON.stringify(Array.from(expandedDates))
      );
    }
  }, [expandedDates, storageKey]);

  if (!calendar) return null;

  if (weeks.length === 0) return null;

  const handleCalendarSubmit = async (values) => {
    setIsLoading(true);
    const updatedCalendar: string[][] = dates.map((date, index) => [
      date,
      values[`calendar${index}`]
    ]);

    const data = {
      calendar: updatedCalendar
    };

    try {
      const res = await fetch(`/api/user/update/${user.id}`, {
        method: "PUT",
        body: JSON.stringify(data)
      });
      if (!res.ok) {
        throw new Error("Updating data failed");
      }
      const updatedUser = await res.json();
      setIsUpdated(true);
      setUser(updatedUser);
    } catch (error) {
      console.log(error);
    }
    setIsLoading(false);
  };

  const calendarInitials = calendar.map((date, index) => ({
    [`calendar${index}`]: date[1] ?? ""
  }));

  return (
    <div className="calendar">
      {showEditButton && (
        <SurmaButton onClick={() => setIsUpdated(!isUpdated)}>
          {isUpdated
            ? t("playerPage.calendar.editButton")
            : t("playerPage.calendar.cancelButton")}
        </SurmaButton>
      )}

      {isUpdated ? (
        <div>
          {weeks[weekNumber].map((calendarElement) => {
            return (
              <Accordion
                key={calendarElement[0]}
                disableGutters
                square
                expanded={expandedDates.has(calendarElement[0])}
                onChange={(_event, isExpanded) => {
                  const newExpanded = new Set(expandedDates);
                  if (isExpanded) {
                    newExpanded.add(calendarElement[0]);
                  } else {
                    newExpanded.delete(calendarElement[0]);
                  }
                  setExpandedDates(newExpanded);
                }}
                sx={{
                  borderRadius: "12px",
                  overflow: "hidden",
                  mb: 1.5,
                  border: "1px solid rgba(34, 23, 23, 0.15)",
                  boxShadow: "0 4px 14px rgba(34, 23, 23, 0.08)"
                }}
              >
                <AccordionSummary
                  expandIcon={<ExpandMoreIcon sx={{ color: "white" }} />}
                  sx={{
                    backgroundColor: "rgb(34, 23, 23)",
                    color: "white",
                    minHeight: "52px",
                    "& .MuiAccordionSummary-content": {
                      fontFamily: "monospace",
                      fontSize: "large"
                    },
                    "& .MuiAccordionSummary-expandIconWrapper": {
                      color: "white"
                    }
                  }}
                >
                  {<p>{calendarElement[0]}</p>}
                </AccordionSummary>
                <AccordionDetails
                  sx={{
                    backgroundColor: "rgb(34, 23, 23)",
                    color: "white",
                    borderTop: "2px solid white",
                    px: 2.5,
                    py: 2
                  }}
                >
                  <Markdown>{calendarElement[1]}</Markdown>
                </AccordionDetails>
              </Accordion>
            );
          })}

          <div
            style={{
              display: "flex",
              gap: "20px"
            }}
          >
            {weekNumber > 0 && (
              <SurmaButton onClick={() => setSlideNumber(weekNumber - 1)}>
                {t("playerPage.calendar.previousButton")}
              </SurmaButton>
            )}
            {weekNumber < weeks.length - 1 && (
              <SurmaButton onClick={() => setSlideNumber(weekNumber + 1)}>
                {t("playerPage.calendar.nextButton")}
              </SurmaButton>
            )}
          </div>
        </div>
      ) : (
        <Formik
          enableReinitialize={true}
          initialValues={Object.assign({}, ...calendarInitials)}
          onSubmit={async (values) => {
            await handleCalendarSubmit(values);
          }}
        >
          <Form>
            <Markdown>{t("playerPage.calendar.markdown")}</Markdown>
            <SurmaButton loading={isLoading} type="submit">
              {t("playerPage.calendar.saveButton")}
            </SurmaButton>
            {dates.map((date: string, index) => (
              <div key={index}>
                <label>{date}</label>
                <Field name={`calendar${index}`} as="textarea" />
              </div>
            ))}
            <SurmaButton loading={isLoading} type="submit">
              {t("playerPage.calendar.saveButton")}
            </SurmaButton>
          </Form>
        </Formik>
      )}
    </div>
  );
};
