/**
 * Создаёт готовую Google Forms для исследовательской работы «ЛидаГид».
 *
 * Как запускать:
 * 1. Откройте https://script.google.com/home и создайте новый проект.
 * 2. Вставьте этот код вместо стандартного.
 * 3. Выберите функцию createLidaGidSurveyRu и нажмите Run.
 * 4. Разрешите доступ к Forms и Sheets.
 * 5. В Execution log найдите ссылки на форму, редактирование и таблицу ответов.
 *
 * Важно: запускать один раз. Повторный запуск создаст вторую форму и вторую таблицу.
 */
function createLidaGidSurveyRu() {
  const form = FormApp.create("Анкета: нужен ли Лиде цифровой аудиогид?");
  form.setDescription(
    "Короткая анонимная анкета для исследовательской работы «ЛидаГид». 7 вопросов, около 2 минут. " +
    "Фамилию и класс указывать не нужно."
  );
  form.setCollectEmail(false);
  form.setLimitOneResponsePerUser(false);
  form.setShowLinkToRespondAgain(false);
  form.setProgressBar(true);
  form.setConfirmationMessage("Спасибо за участие!");

  form.addMultipleChoiceItem()
    .setTitle("1. Кто вы?")
    .setChoiceValues(["Ученик", "Учитель"])
    .setRequired(true);

  form.addMultipleChoiceItem()
    .setTitle("2. Пользовались ли вы когда-нибудь аудиогидом или цифровым путеводителем во время поездки или экскурсии?")
    .setChoiceValues([
      "Да, часто",
      "Да, несколько раз",
      "Нет, но хотел(а) бы попробовать",
      "Нет, мне это не интересно"
    ])
    .setRequired(true);

  form.addCheckboxItem()
    .setTitle("3. Что больше всего мешает пользоваться такими гидами?")
    .setHelpText("Можно отметить несколько вариантов.")
    .setChoiceValues([
      "Нужно устанавливать приложение",
      "Платно",
      "Мало информации о небольших городах",
      "Неудобно искать нужный объект",
      "Нет удобного языка"
    ])
    .showOtherOption(true)
    .setRequired(true);

  const features = form.addCheckboxItem()
    .setTitle("4. Какие функции гида для вас наиболее важны?")
    .setHelpText("Выберите не более 3 вариантов.")
    .setChoiceValues([
      "Аудиогид",
      "Интерактивная карта",
      "Работа без интернета",
      "QR-код у объекта",
      "Квизы для проверки знаний",
      "Несколько языков",
      "Фото и описания"
    ])
    .setRequired(true);

  features.setValidation(
    FormApp.createCheckboxValidation()
      .setHelpText("Выберите не более 3 вариантов.")
      .requireSelectAtMost(3)
      .build()
  );

  form.addMultipleChoiceItem()
    .setTitle("5. Готовы ли вы пользоваться бесплатным гидом по Лиде, который открывается в браузере без установки?")
    .setChoiceValues([
      "Да",
      "Скорее да",
      "Скорее нет",
      "Нет",
      "Затрудняюсь ответить"
    ])
    .setRequired(true);

  form.addMultipleChoiceItem()
    .setTitle("6. Будет ли полезен такой гид на уроке географии или краеведения либо во время школьной экскурсии?")
    .setChoiceValues([
      "Да",
      "Скорее да",
      "Скорее нет",
      "Нет",
      "Затрудняюсь ответить"
    ])
    .setRequired(true);

  form.addMultipleChoiceItem()
    .setTitle("7. Какой язык интерфейса вам удобнее?")
    .setChoiceValues([
      "Белорусский",
      "Русский",
      "Английский",
      "Не имеет значения"
    ])
    .setRequired(true);

  const sheet = SpreadsheetApp.create("Ответы: Анкета ЛидаГид");
  form.setDestination(FormApp.DestinationType.SPREADSHEET, sheet.getId());

  Logger.log("ФОРМА ДЛЯ РЕСПОНДЕНТОВ: " + form.getPublishedUrl());
  Logger.log("РЕДАКТИРОВАНИЕ ФОРМЫ: " + form.getEditUrl());
  Logger.log("ТАБЛИЦА ОТВЕТОВ: " + sheet.getUrl());
}
